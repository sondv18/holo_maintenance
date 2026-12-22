// SPDX-License-Identifier: GPL-3.0-or-later
// Lịch bảo dưỡng định kỳ (BR-35): mỗi kế hoạch có chu kỳ tháng và kỳ kế tiếp; đến hạn thì tạo phiếu bảo dưỡng
// (một kỳ chỉ một phiếu, chống trùng bằng chỉ mục plan_id + plan_due), rồi kỳ kế tiếp tự lùi thêm một chu kỳ.
import type { z } from 'zod';
import { addMonths, type JobDto, type PlanCreateJobInput, type PlanDto, type PlanFromJobInput, type PlanInput, type PlanQuery } from '@maintenance/shared';
import type { Actor, AppContext } from '../core/context.ts';
import type { Row } from '../db/database.ts';
import { badRequest, conflict, notFound } from '../core/errors.ts';
import { uuidv7 } from '../core/ids.ts';
import { requirePerm } from './perm.ts';
import { shopDay } from './shop.ts';
import { createJob, jobDto, resolveCustomer } from './jobs.ts';

const SELECT = `SELECT p.*, c.name AS c_name, c.phone AS c_phone, a.name AS area_name, k.name AS skill_name FROM maintenance_plans p
  JOIN customers c ON c.id = p.customer_id LEFT JOIN areas a ON a.id = p.area_id LEFT JOIN skills k ON k.id = p.skill_id`;
const OPEN = "('new','scheduled','surveying','quoted','waiting_parts','working','checking','ready')";

function dto(ctx: AppContext, r: Row): PlanDto {
  const open = ctx.db.get<Row>(`SELECT id, code, status FROM jobs WHERE plan_id = ? AND status IN ${OPEN} ORDER BY created_at DESC LIMIT 1`, r.id);
  const last = ctx.db.get<Row>("SELECT id, code, done_at FROM jobs WHERE plan_id = ? AND status = 'done' ORDER BY done_at DESC LIMIT 1", r.id);
  return {
    id: r.id,
    customerId: r.customer_id,
    customerName: r.c_name,
    customerPhone: r.c_phone,
    address: r.address,
    areaId: r.area_id ?? null,
    areaName: r.area_name ?? '',
    skillId: r.skill_id ?? null,
    skillName: r.skill_name ?? '',
    device: r.device,
    brand: r.brand,
    intervalMonths: r.interval_months,
    nextDue: r.next_due,
    serviceId: r.service_id ?? null,
    note: r.note,
    active: !!r.active,
    due: !!r.active && r.next_due <= shopDay(ctx),
    openJob: open ? { id: open.id, code: open.code, status: open.status } : null,
    lastJob: last ? { id: last.id, code: last.code, doneAt: last.done_at ?? null } : null,
  };
}

function loadPlan(ctx: AppContext, id: string): Row {
  const r = ctx.db.get<Row>(`${SELECT} WHERE p.id = ?`, id);
  if (!r) throw notFound('Lịch bảo dưỡng');
  return r;
}

export function listPlans(ctx: AppContext, actor: Actor, q: z.infer<typeof PlanQuery>): PlanDto[] {
  requirePerm(actor, 'plan.manage');
  const where: string[] = [];
  const params: (string | number)[] = [];
  if (q.dueWithin !== undefined) {
    where.push('p.active = 1', 'p.next_due <= ?');
    params.push(addDays(shopDay(ctx), q.dueWithin));
  }
  const s = q.q.trim();
  if (s) {
    const digits = s.replace(/\D/g, '');
    where.push(`(c.name LIKE ? COLLATE NOCASE OR p.address LIKE ? COLLATE NOCASE OR p.device LIKE ? COLLATE NOCASE${digits.length >= 3 ? ' OR c.phone LIKE ?' : ''})`);
    params.push(`%${s}%`, `%${s}%`, `%${s}%`, ...(digits.length >= 3 ? [`%${digits}%`] : []));
  }
  return ctx.db
    .all<Row>(`${SELECT} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY p.active DESC, p.next_due, c.name LIMIT 500`, ...params)
    .map((r) => dto(ctx, r));
}

function addDays(d: string, n: number): string {
  return new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
}

function checkRefs(ctx: AppContext, i: { areaId: string | null; skillId: string | null; serviceId: string | null }): void {
  if (i.areaId && !ctx.db.get('SELECT 1 FROM areas WHERE id = ?', i.areaId)) throw notFound('Khu vực');
  if (i.skillId && !ctx.db.get('SELECT 1 FROM skills WHERE id = ?', i.skillId)) throw notFound('Kỹ năng');
  if (i.serviceId && !ctx.db.get('SELECT 1 FROM services WHERE id = ?', i.serviceId)) throw notFound('Công việc');
}

export function savePlan(ctx: AppContext, actor: Actor, id: string | null, i: z.infer<typeof PlanInput>): PlanDto {
  requirePerm(actor, 'plan.manage');
  checkRefs(ctx, i);
  const pid = id ?? uuidv7();
  ctx.db.tx(() => {
    const customerId = resolveCustomer(ctx, i);
    const now = ctx.now();
    if (id) {
      const before = loadPlan(ctx, id);
      ctx.db.run(
        'UPDATE maintenance_plans SET customer_id=?, address=?, area_id=?, skill_id=?, device=?, brand=?, interval_months=?, next_due=?, service_id=?, note=?, active=?, updated_at=? WHERE id=?',
        customerId,
        i.address,
        i.areaId,
        i.skillId,
        i.device,
        i.brand,
        i.intervalMonths,
        i.nextDue,
        i.serviceId,
        i.note,
        i.active ? 1 : 0,
        now,
        id,
      );
      ctx.audit(actor, 'plan.update', 'plan', id, { before: { nextDue: before.next_due, intervalMonths: before.interval_months, active: !!before.active }, after: i });
    } else {
      insertPlan(ctx, actor, pid, customerId, i);
    }
  });
  ctx.notify('plans');
  return dto(ctx, loadPlan(ctx, pid));
}

function insertPlan(ctx: AppContext, actor: Actor, id: string, customerId: string, i: Omit<z.infer<typeof PlanInput>, 'customerId' | 'customerName' | 'customerPhone'>): void {
  const now = ctx.now();
  ctx.db.run(
    `INSERT INTO maintenance_plans(id, customer_id, address, area_id, skill_id, device, brand, interval_months, next_due, service_id, note, active, created_by, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    id,
    customerId,
    i.address,
    i.areaId,
    i.skillId,
    i.device,
    i.brand,
    i.intervalMonths,
    i.nextDue,
    i.serviceId,
    i.note,
    i.active ? 1 : 0,
    actor.userId,
    now,
    now,
  );
  ctx.audit(actor, 'plan.create', 'plan', id, i);
}

/** Lập lịch bảo dưỡng từ phiếu đã nghiệm thu: kỳ đầu = ngày nghiệm thu + chu kỳ. Một thiết bị một kế hoạch đang chạy. */
export function planFromJob(ctx: AppContext, actor: Actor, i: z.infer<typeof PlanFromJobInput>): PlanDto {
  requirePerm(actor, 'plan.manage');
  const job = ctx.db.get<Row>('SELECT * FROM jobs WHERE id = ?', i.jobId);
  if (!job) throw notFound('Phiếu');
  if (job.status !== 'done') throw badRequest('Chỉ lập lịch bảo dưỡng từ phiếu đã nghiệm thu');
  const dup = ctx.db.get<Row>('SELECT id FROM maintenance_plans WHERE active = 1 AND customer_id = ? AND address = ? AND device = ?', job.customer_id, job.address, job.device);
  if (dup) throw conflict('PLAN_EXISTS', 'Thiết bị này đã có lịch bảo dưỡng đang chạy');
  const id = uuidv7();
  ctx.db.tx(() =>
    insertPlan(ctx, actor, id, job.customer_id as string, {
      address: job.address,
      areaId: job.area_id ?? null,
      skillId: job.skill_id ?? null,
      device: job.device,
      brand: job.brand,
      intervalMonths: i.intervalMonths,
      nextDue: addMonths(job.done_day as string, i.intervalMonths),
      serviceId: null,
      note: `Từ phiếu ${job.code}`,
      active: true,
    }),
  );
  ctx.notify('plans');
  return dto(ctx, loadPlan(ctx, id));
}

/** Tạo phiếu cho kỳ đang đến hạn; `due` là kỳ người dùng đang thấy (lệch thì báo tải lại). Kỳ kế tiếp lùi một chu kỳ. */
export function createJobFromPlan(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof PlanCreateJobInput>): { plan: PlanDto; job: JobDto } {
  requirePerm(actor, 'plan.manage');
  const done = ctx.db.get<Row>('SELECT id FROM jobs WHERE client_key = ?', i.clientKey);
  let jobId = (done?.id as string) ?? '';
  if (!done)
    ctx.db.tx(() => {
      const p = loadPlan(ctx, id);
      if (!p.active) throw badRequest('Lịch bảo dưỡng đã ngưng');
      if (p.next_due !== i.due) throw conflict('STALE', `Kỳ bảo dưỡng đã đổi sang ${p.next_due}, tải lại để xem`);
      if (ctx.db.get('SELECT 1 FROM jobs WHERE plan_id = ? AND plan_due = ?', id, i.due)) throw conflict('PLAN_JOB_EXISTS', 'Kỳ này đã có phiếu bảo dưỡng');
      const svc = p.service_id ? ctx.db.get<Row>('SELECT name, price FROM services WHERE id = ?', p.service_id) : undefined;
      const r = createJob(
        ctx,
        actor,
        {
          clientKey: i.clientKey,
          customerId: p.customer_id,
          customerName: '',
          customerPhone: '',
          address: p.address,
          areaId: p.area_id ?? null,
          skillId: p.skill_id ?? null,
          device: p.device,
          brand: p.brand,
          serial: '',
          issue: `Bảo dưỡng định kỳ kỳ ${i.due}${svc ? `: ${svc.name}` : ''}`,
          priority: 'normal',
          requestedAt: null,
          accessNote: '',
          intakeNote: p.note,
          estimate: (svc?.price as number) ?? 0,
          techStaffId: null,
          warrantyOf: null,
          planId: id,
          deposit: null,
        },
        i.due,
      );
      jobId = r.job.id;
      ctx.db.run('UPDATE maintenance_plans SET next_due = ?, updated_at = ? WHERE id = ?', addMonths(i.due, p.interval_months as number), ctx.now(), id);
    });
  ctx.notify('plans', 'jobs');
  return { plan: dto(ctx, loadPlan(ctx, id)), job: jobDto(ctx, jobId) };
}
