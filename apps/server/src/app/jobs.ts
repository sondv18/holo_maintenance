// SPDX-License-Identifier: GPL-3.0-or-later
// PHIẾU VIỆC tại nhà khách nhiều trạng thái (docs/02-dac-ta.md mục 2–5): nhận yêu cầu → hẹn lịch → khảo sát →
// báo giá → khách duyệt → chờ vật tư / làm → kiểm tra → chờ nghiệm thu → nghiệm thu. Mọi thay đổi ghi job_events (BR-07).
// Lịch hẹn, phân KTV, check-in/out, giờ công ở dispatch.ts.
import type { z } from 'zod';
import {
  JOB_FLOW,
  JOB_STATUSES,
  JOB_STATUS_LABELS,
  OPEN_STATUSES,
  QUOTABLE,
  isFinal,
  jobDue,
  lineCommission,
  movingAverageCost,
  roleCan,
  splitDiscount,
  type AcceptInput,
  type ApproveInput,
  type AssignInput,
  type IssuePartInput,
  type JobCancelInput,
  type JobCreateInput,
  type JobCreateResultDto,
  type JobDto,
  type JobEditInput,
  type JobEventKind,
  type JobListItemDto,
  type JobListQuery,
  type JobStatus,
  type JobStatusInput,
  type NoteInput,
  type PaymentInput,
  type PhotoInput,
  type QuoteInput,
  type RefundInput,
  type ReturnPartInput,
  type WarrantyLookupDto,
  type StatusCounts,
} from '@maintenance/shared';
import type { Actor, AppContext } from '../core/context.ts';
import type { Row } from '../db/database.ts';
import { badRequest, conflict, forbidden, notFound } from '../core/errors.ts';
import { uuidv7 } from '../core/ids.ts';
import { requirePerm } from './perm.ts';
import { getShop, shopDay } from './shop.ts';
import { assertOpen } from './payroll.ts';

const DAY_MS = 86_400_000;
const MAX_PHOTOS = 8;
const MAX_PHOTO_BYTES = 1_500_000;

// ---------- tiện ích (dùng chung với dispatch.ts, plans.ts)
export function load(ctx: AppContext, id: string): Row {
  const r = ctx.db.get<Row>('SELECT * FROM jobs WHERE id = ?', id);
  if (!r) throw notFound('Phiếu');
  return r;
}

/** BR-06: người dùng thao tác trên trạng thái cũ (máy khác vừa đổi) thì báo xung đột, không ghi đè. */
export function expectStatus(job: Row, from: JobStatus): void {
  if (job.status !== from) throw conflict('STALE', `Phiếu đang ở trạng thái ${JOB_STATUS_LABELS[job.status as JobStatus]}, tải lại để xem`);
}
export function assertNotFinal(job: Row): void {
  if (job.status === 'done') throw conflict('DONE', 'Phiếu đã nghiệm thu, điều chỉnh bằng chứng từ hoàn tiền hoặc phiếu bảo hành');
  if (job.status === 'cancelled') throw conflict('CANCELLED', 'Phiếu đã hủy');
}

export function event(ctx: AppContext, actor: Actor, jobId: string, kind: JobEventKind, from: string | null, to: string | null, note = '', meta?: unknown): void {
  ctx.db.run(
    'INSERT INTO job_events(id, job_id, kind, from_status, to_status, note, meta_json, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?)',
    uuidv7(),
    jobId,
    kind,
    from,
    to,
    note,
    meta === undefined ? null : JSON.stringify(meta),
    actor.userId,
    ctx.now(),
  );
}

export function setStatus(ctx: AppContext, actor: Actor, job: Row, to: JobStatus, kind: JobEventKind, note = '', meta?: unknown): void {
  const now = ctx.now();
  ctx.db.run(
    'UPDATE jobs SET status = ?, status_at = ?, ready_at = CASE WHEN ? = \'ready\' THEN ? ELSE ready_at END, updated_by = ?, updated_at = ? WHERE id = ?',
    to,
    now,
    to,
    now,
    actor.userId,
    now,
    job.id,
  );
  event(ctx, actor, job.id, kind, job.status, to, note, meta);
  job.status = to;
}

function money(ctx: AppContext, jobId: string) {
  const s = ctx.db.get<Row>(
    `SELECT
      COALESCE((SELECT SUM(amount) FROM job_lines WHERE job_id = ? AND state = 'approved'), 0) AS approved,
      COALESCE((SELECT SUM(amount) FROM job_lines WHERE job_id = ? AND state = 'pending'), 0) AS pending,
      COALESCE((SELECT SUM(CASE WHEN kind = 'refund' THEN -amount ELSE amount END) FROM job_payments WHERE job_id = ?), 0) AS paid,
      COALESCE((SELECT SUM(cost) FROM job_lines WHERE job_id = ?), 0) AS cost`,
    jobId,
    jobId,
    jobId,
    jobId,
  )!;
  return { approved: s.approved as number, pending: s.pending as number, paid: s.paid as number, cost: s.cost as number };
}

function dueOf(ctx: AppContext, job: Row): number {
  if (job.status === 'done') return job.due as number;
  if (job.status === 'cancelled') return 0;
  return jobDue(money(ctx, job.id).approved, job.discount, job.inspection_fee);
}

export function techStaff(ctx: AppContext, id: string): Row {
  const s = ctx.db.get<Row>('SELECT * FROM staff WHERE id = ?', id);
  if (!s) throw notFound('Kỹ thuật viên');
  if (!s.is_tech || !s.active) throw badRequest(`${s.name} không phải kỹ thuật viên đang làm`);
  return s;
}

function nextCode(ctx: AppContext, day: string): string {
  const prefix = `BT-${day.slice(2, 4)}${day.slice(5, 7)}${day.slice(8, 10)}-`;
  const last = ctx.db.get<Row>('SELECT code FROM jobs WHERE code LIKE ? ORDER BY code DESC LIMIT 1', prefix + '%');
  const n = last ? Number(String(last.code).slice(prefix.length)) + 1 : 1;
  return prefix + String(n).padStart(3, '0');
}

/** Phiếu ở các trạng thái này mà không có lượt đến nào đang chờ thì cần điều phối (BR-30). */
export const NEEDS_VISIT: JobStatus[] = ['new', 'waiting_parts', 'working', 'checking'];
const inList = (xs: readonly string[]) => xs.map((x) => `'${x}'`).join(',');
const BUSY = "v.status IN ('planned','in_progress')";
/** BR-15: còn lượt đã hẹn mà quá giờ hẹn chưa check-in. */
const LATE_SQL = `EXISTS (SELECT 1 FROM visits v WHERE v.job_id = j.id AND v.status = 'planned' AND v.start_at < ?)`;
const UNSCHEDULED_SQL = `j.status IN (${inList(NEEDS_VISIT)}) AND NOT EXISTS (SELECT 1 FROM visits v WHERE v.job_id = j.id AND ${BUSY})`;

const LIST_SQL = `SELECT j.*, c.name AS c_name, c.phone AS c_phone, s.name AS tech_name, a.name AS area_name, k.name AS skill_name,
  COALESCE((SELECT SUM(amount) FROM job_lines l WHERE l.job_id = j.id AND l.state = 'approved'), 0) AS approved_sum,
  COALESCE((SELECT SUM(CASE WHEN p.kind = 'refund' THEN -p.amount ELSE p.amount END) FROM job_payments p WHERE p.job_id = j.id), 0) AS paid_sum,
  (SELECT MIN(v.start_at) FROM visits v WHERE v.job_id = j.id AND ${BUSY}) AS next_visit_at,
  (SELECT MIN(v.start_at) FROM visits v WHERE v.job_id = j.id AND v.status = 'planned') AS next_planned_at
  FROM jobs j JOIN customers c ON c.id = j.customer_id LEFT JOIN staff s ON s.id = j.tech_staff_id
  LEFT JOIN areas a ON a.id = j.area_id LEFT JOIN skills k ON k.id = j.skill_id`;

export function listItem(ctx: AppContext, r: Row): JobListItemDto {
  const due = r.status === 'done' ? r.due : r.status === 'cancelled' ? 0 : jobDue(r.approved_sum, r.discount, r.inspection_fee);
  const now = ctx.now();
  return {
    id: r.id,
    code: r.code,
    status: r.status,
    result: r.result ?? null,
    customerName: r.c_name,
    customerPhone: r.c_phone,
    address: r.address,
    areaId: r.area_id ?? null,
    areaName: r.area_name ?? '',
    skillId: r.skill_id ?? null,
    skillName: r.skill_name ?? '',
    device: r.device,
    brand: r.brand,
    serial: r.serial,
    issue: r.issue,
    priority: r.priority,
    techStaffId: r.tech_staff_id ?? null,
    techName: r.tech_name ?? '',
    requestedAt: r.requested_at ?? null,
    nextVisitAt: r.next_visit_at ?? null,
    // BR-15: đã qua giờ hẹn mà KTV chưa check-in
    late: !!r.next_planned_at && r.next_planned_at < now,
    due,
    paid: r.paid_sum,
    isWarranty: !!r.warranty_of,
    planId: r.plan_id ?? null,
    createdAt: r.created_at,
    statusAt: r.status_at,
    doneAt: r.done_at ?? null,
  };
}

/** Danh sách phiếu mở chưa có lịch hẹn (màn điều phối). */
export function unscheduledJobs(ctx: AppContext): JobListItemDto[] {
  return ctx.db
    .all<Row>(`${LIST_SQL} WHERE ${UNSCHEDULED_SQL} ORDER BY CASE j.priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'normal' THEN 2 ELSE 3 END, j.created_at LIMIT 200`)
    .map((r) => listItem(ctx, r));
}

function userNames(ctx: AppContext): Map<string, string> {
  return new Map(ctx.db.all<Row>('SELECT id, full_name FROM users').map((u) => [u.id as string, u.full_name as string]));
}

export function jobDto(ctx: AppContext, id: string): JobDto {
  const r = ctx.db.get<Row>(`${LIST_SQL} WHERE j.id = ?`, id);
  if (!r) throw notFound('Phiếu');
  const base = listItem(ctx, r);
  const users = userNames(ctx);
  const staffNames = new Map(ctx.db.all<Row>('SELECT id, name FROM staff').map((s) => [s.id as string, s.name as string]));
  const labor = ctx.db.get<Row>('SELECT COALESCE(SUM(vs.minutes), 0) AS m FROM visit_staff vs JOIN visits v ON v.id = vs.visit_id WHERE v.job_id = ?', id)!.m as number;
  const m = money(ctx, id);
  const lines = ctx.db.all<Row>('SELECT * FROM job_lines WHERE job_id = ? ORDER BY round, sort, created_at', id);
  const orig = r.warranty_of ? ctx.db.get<Row>('SELECT code FROM jobs WHERE id = ?', r.warranty_of) : null;
  return {
    ...base,
    day: r.day,
    customerId: r.customer_id,
    accessNote: r.access_note,
    intakeNote: r.intake_note,
    estimate: r.estimate,
    warrantyOf: r.warranty_of ?? null,
    warrantyOfCode: (orig?.code as string) ?? null,
    diagnosis: r.diagnosis,
    inspectionFee: r.inspection_fee,
    discount: r.discount,
    discountReason: r.discount_reason,
    quoteRound: r.quote_round,
    approvedAmount: m.approved,
    pendingAmount: m.pending,
    balance: base.due - m.paid,
    partsCost: m.cost,
    oldPartsReturned: !!r.old_parts_returned,
    signerName: r.signer_name,
    signerPhone: r.signer_phone,
    cancelReason: r.cancel_reason ?? null,
    createdBy: r.created_by ? (users.get(r.created_by) ?? null) : null,
    responseMinutes: r.first_checkin_at ? Math.max(0, Math.round((r.first_checkin_at - r.created_at) / 60_000)) : null,
    laborMinutes: labor,
    lines: lines.map((l) => ({
      id: l.id,
      kind: l.kind,
      partId: l.part_id ?? null,
      serviceId: l.service_id ?? null,
      name: l.name,
      qty: l.qty,
      price: l.price,
      amount: l.amount,
      state: l.state,
      round: l.round,
      staffId: l.staff_id ?? null,
      staffName: l.staff_id ? (staffNames.get(l.staff_id) ?? '') : '',
      issuedQty: l.issued_qty,
      cost: l.cost,
      warrantyDays: l.warranty_days,
      warrantyUntil: l.warranty_until ?? null,
      underWarranty: !!l.under_warranty,
      warrantyLineId: l.warranty_line_id ?? null,
      commission: l.commission,
      decidedAt: l.decided_at ?? null,
    })),
    payments: ctx.db.all<Row>('SELECT * FROM job_payments WHERE job_id = ? ORDER BY created_at', id).map((p) => ({
      id: p.id,
      kind: p.kind,
      method: p.method,
      amount: p.amount,
      note: p.note,
      day: p.day,
      by: p.created_by ? (users.get(p.created_by) ?? null) : null,
      at: p.created_at,
      collectorStaffId: p.collector_staff_id ?? null,
      collectorName: p.collector_staff_id ? (staffNames.get(p.collector_staff_id) ?? '') : '',
      remittedAt: p.remit_id ? ((ctx.db.get<Row>('SELECT created_at FROM cod_remits WHERE id = ?', p.remit_id)?.created_at as number) ?? null) : null,
    })),
    events: ctx.db.all<Row>('SELECT * FROM job_events WHERE job_id = ? ORDER BY created_at, id', id).map((e) => ({
      id: e.id,
      kind: e.kind,
      fromStatus: e.from_status ?? null,
      toStatus: e.to_status ?? null,
      note: e.note,
      by: e.created_by ? (users.get(e.created_by) ?? null) : null,
      at: e.created_at,
    })),
    photos: ctx.db.all<Row>('SELECT id, kind, caption, created_at FROM job_photos WHERE job_id = ? ORDER BY created_at', id).map((p) => ({ id: p.id, kind: p.kind, caption: p.caption, at: p.created_at })),
    warrantyJobs: ctx.db.all<Row>('SELECT id, code, status FROM jobs WHERE warranty_of = ? ORDER BY created_at', id).map((w) => ({ id: w.id, code: w.code, status: w.status })),
  };
}

export function getJob(ctx: AppContext, actor: Actor, id: string): JobDto {
  requirePerm(actor, 'job.view');
  return jobDto(ctx, id);
}

// ---------- danh sách, tìm kiếm, lọc
export function listJobs(ctx: AppContext, actor: Actor, q: z.infer<typeof JobListQuery>): JobListItemDto[] {
  requirePerm(actor, 'job.view');
  const where: string[] = [];
  const params: (string | number)[] = [];
  const open = inList(OPEN_STATUSES);
  switch (q.filter) {
    case 'open':
      where.push(`j.status IN (${open})`);
      break;
    case 'mine': {
      const me = ctx.db.get<Row>('SELECT id FROM staff WHERE user_id = ?', actor.userId);
      where.push(`j.status IN (${open})`, 'j.tech_staff_id = ?');
      params.push((me?.id as string) ?? '-');
      break;
    }
    case 'unscheduled':
      where.push(UNSCHEDULED_SQL);
      break;
    case 'late':
      where.push(`j.status IN (${open})`, LATE_SQL);
      params.push(ctx.now());
      break;
    case 'ready':
      where.push("j.status = 'ready'");
      break;
    case 'quoted':
      where.push("j.status = 'quoted'");
      break;
    case 'done':
      where.push("j.status = 'done'");
      break;
    case 'cancelled':
      where.push("j.status = 'cancelled'");
      break;
    default:
      break;
  }
  if (q.status) {
    where.push('j.status = ?');
    params.push(q.status);
  }
  if (q.tech) {
    where.push('(j.tech_staff_id = ? OR EXISTS (SELECT 1 FROM visits v JOIN visit_staff vs ON vs.visit_id = v.id WHERE v.job_id = j.id AND vs.staff_id = ?))');
    params.push(q.tech, q.tech);
  }
  if (q.area) {
    where.push('j.area_id = ?');
    params.push(q.area);
  }
  if (q.priority) {
    where.push('j.priority = ?');
    params.push(q.priority);
  }
  if (q.from) {
    where.push('j.day >= ?');
    params.push(q.from);
  }
  if (q.to) {
    where.push('j.day <= ?');
    params.push(q.to);
  }
  const s = q.q.trim();
  if (s) {
    const digits = s.replace(/\D/g, '');
    const like = `%${s}%`;
    const parts = ['j.code LIKE ? COLLATE NOCASE', 'c.name LIKE ? COLLATE NOCASE', 'j.device LIKE ? COLLATE NOCASE', 'j.brand LIKE ? COLLATE NOCASE', 'j.serial LIKE ? COLLATE NOCASE', 'j.address LIKE ? COLLATE NOCASE'];
    params.push(like, like, like, like, like, like);
    if (digits.length >= 3) {
      parts.push('c.phone LIKE ?');
      params.push(`%${digits}%`);
    }
    where.push(`(${parts.join(' OR ')})`);
  }
  const sql = `${LIST_SQL} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY j.created_at DESC LIMIT ?`;
  return ctx.db.all<Row>(sql, ...params, q.limit).map((r) => listItem(ctx, r));
}

/** Số phiếu theo trạng thái (bảng việc, tổng quan), số phiếu trễ hẹn và chưa có lịch. */
export function statusCounts(ctx: AppContext): StatusCounts {
  const out: Record<string, number> = {};
  for (const r of ctx.db.all<Row>('SELECT status, COUNT(*) AS n FROM jobs GROUP BY status')) out[r.status] = r.n;
  const late = ctx.db.get<Row>(`SELECT COUNT(*) AS n FROM jobs j WHERE j.status IN (${inList(OPEN_STATUSES)}) AND ${LATE_SQL}`, ctx.now())!.n as number;
  const unscheduled = ctx.db.get<Row>(`SELECT COUNT(*) AS n FROM jobs j WHERE ${UNSCHEDULED_SQL}`)!.n as number;
  const zero = Object.fromEntries(JOB_STATUSES.map((x) => [x, 0]));
  return { ...zero, ...out, late, unscheduled } as StatusCounts;
}

// ---------- nhận yêu cầu (BR-01 đến BR-05)
export function resolveCustomer(ctx: AppContext, i: { customerId: string | null; customerName: string; customerPhone: string }): string {
  if (i.customerId) {
    if (!ctx.db.get('SELECT 1 FROM customers WHERE id = ?', i.customerId)) throw notFound('Khách hàng');
    return i.customerId;
  }
  if (!i.customerName && !i.customerPhone) throw badRequest('Nhập tên hoặc số điện thoại khách');
  if (i.customerPhone) {
    const ex = ctx.db.get<Row>('SELECT id, name FROM customers WHERE phone = ?', i.customerPhone);
    if (ex) {
      if (!ex.name && i.customerName) ctx.db.run('UPDATE customers SET name = ?, updated_at = ? WHERE id = ?', i.customerName, ctx.now(), ex.id);
      return ex.id as string;
    }
  }
  const id = uuidv7();
  ctx.db.run('INSERT INTO customers(id, name, phone, note, created_at, updated_at) VALUES (?,?,?,?,?,?)', id, i.customerName, i.customerPhone, '', ctx.now(), ctx.now());
  return id;
}

function checkRefs(ctx: AppContext, i: { areaId: string | null; skillId: string | null }): void {
  if (i.areaId && !ctx.db.get('SELECT 1 FROM areas WHERE id = ?', i.areaId)) throw notFound('Khu vực');
  if (i.skillId && !ctx.db.get('SELECT 1 FROM skills WHERE id = ?', i.skillId)) throw notFound('Kỹ năng');
}

export function createJob(ctx: AppContext, actor: Actor, i: z.infer<typeof JobCreateInput>, planDue: string | null = null): JobCreateResultDto {
  requirePerm(actor, 'job.create');
  // BR-03: bấm Lưu hai lần hoặc mạng gửi lại không tạo phiếu thứ hai
  const dup = ctx.db.get<Row>('SELECT id FROM jobs WHERE client_key = ?', i.clientKey);
  if (dup) return { job: jobDto(ctx, dup.id), warnings: ['Phiếu này đã được lưu trước đó'] };
  if (i.planId && !planDue) throw badRequest('Tạo phiếu bảo dưỡng từ màn Bảo dưỡng định kỳ');
  checkRefs(ctx, i);
  if (i.deposit && i.deposit.amount > 0) requirePerm(actor, 'job.accept');
  if (i.techStaffId) {
    requirePerm(actor, 'job.assign');
    techStaff(ctx, i.techStaffId);
  }
  const warnings: string[] = [];
  let orig: Row | undefined;
  if (i.warrantyOf) {
    orig = ctx.db.get<Row>('SELECT * FROM jobs WHERE id = ?', i.warrantyOf);
    if (!orig) throw notFound('Phiếu gốc');
    if (orig.status !== 'done') throw badRequest('Phiếu gốc chưa nghiệm thu nên chưa có bảo hành');
    const live = ctx.db.get<Row>('SELECT COUNT(*) AS n FROM job_lines WHERE job_id = ? AND warranty_until >= ?', orig.id, ctx.now())!.n as number;
    if (!live) warnings.push('Phiếu gốc đã hết hạn bảo hành, các hạng mục tính như phiếu thường');
  }
  if (i.serial) {
    const open = ctx.db.get<Row>(`SELECT code FROM jobs WHERE serial = ? AND status IN (${inList(OPEN_STATUSES)})`, i.serial);
    if (open) warnings.push(`Thiết bị (serial) này đang có phiếu ${open.code} chưa xong`);
  }
  const id = uuidv7();
  const now = ctx.now();
  const shop = getShop(ctx);
  ctx.db.tx(() => {
    const customerId = orig && !i.customerId && !i.customerName && !i.customerPhone ? (orig.customer_id as string) : resolveCustomer(ctx, i);
    const day = shopDay(ctx, now);
    ctx.db.run(
      `INSERT INTO jobs(id, code, day, status, status_at, customer_id, address, area_id, skill_id, device, brand, serial, issue, priority, requested_at,
        access_note, intake_note, estimate, tech_staff_id, warranty_of, plan_id, plan_due, inspection_fee, client_key, created_by, created_at, updated_by, updated_at)
       VALUES (?,?,?,'new',?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      id,
      nextCode(ctx, day),
      day,
      now,
      customerId,
      i.address,
      i.areaId,
      i.skillId,
      i.device,
      i.brand,
      i.serial,
      i.issue,
      i.priority,
      i.requestedAt,
      i.accessNote,
      i.intakeNote,
      i.estimate,
      i.techStaffId,
      i.warrantyOf,
      i.planId,
      planDue,
      orig ? 0 : shop.inspectionFee,
      i.clientKey,
      actor.userId,
      now,
      actor.userId,
      now,
    );
    // Khách chưa có địa chỉ: lưu địa chỉ làm việc đầu tiên vào hồ sơ khách
    ctx.db.run("UPDATE customers SET address = ? WHERE id = ? AND address = ''", i.address, customerId);
    event(ctx, actor, id, 'create', null, 'new', i.issue);
    if (orig) event(ctx, actor, orig.id, 'warranty', null, null, `Mở phiếu bảo hành ${nextCodeOf(ctx, id)}`);
    if (i.deposit && i.deposit.amount > 0) {
      ctx.db.run(
        "INSERT INTO job_payments(id, job_id, kind, method, amount, note, day, client_key, created_by, created_at) VALUES (?,?,'deposit',?,?,?,?,?,?,?)",
        uuidv7(),
        id,
        i.deposit.method,
        i.deposit.amount,
        'Cọc khi nhận yêu cầu',
        day,
        `${i.clientKey}:dep`,
        actor.userId,
        now,
      );
      event(ctx, actor, id, 'payment', null, null, 'Cọc khi nhận yêu cầu', { amount: i.deposit.amount, method: i.deposit.method });
    }
    if (i.techStaffId) event(ctx, actor, id, 'assign', null, null, '', { techStaffId: i.techStaffId });
    ctx.audit(actor, 'job.create', 'job', id, { device: i.device, address: i.address, warrantyOf: i.warrantyOf, planId: i.planId });
  });
  ctx.notify('jobs');
  return { job: jobDto(ctx, id), warnings };
}
const nextCodeOf = (ctx: AppContext, id: string) => (ctx.db.get<Row>('SELECT code FROM jobs WHERE id = ?', id)?.code as string) ?? '';

/** Sửa thông tin phiếu (chưa nghiệm thu), bắt buộc lý do, lưu bản trước khi sửa (kiểm soát chung). */
export function updateJob(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof JobEditInput>): JobDto {
  requirePerm(actor, 'job.create');
  const job = load(ctx, id);
  assertNotFinal(job);
  checkRefs(ctx, i);
  ctx.db.tx(() => {
    const customerId = resolveCustomer(ctx, i);
    const before = {
      customer_id: job.customer_id,
      address: job.address,
      area_id: job.area_id,
      skill_id: job.skill_id,
      device: job.device,
      serial: job.serial,
      issue: job.issue,
      priority: job.priority,
      requested_at: job.requested_at,
    };
    ctx.db.run(
      'UPDATE jobs SET customer_id=?, address=?, area_id=?, skill_id=?, device=?, brand=?, serial=?, issue=?, priority=?, requested_at=?, access_note=?, intake_note=?, estimate=?, updated_by=?, updated_at=? WHERE id=?',
      customerId,
      i.address,
      i.areaId,
      i.skillId,
      i.device,
      i.brand,
      i.serial,
      i.issue,
      i.priority,
      i.requestedAt,
      i.accessNote,
      i.intakeNote,
      i.estimate,
      actor.userId,
      ctx.now(),
      id,
    );
    event(ctx, actor, id, 'edit', null, null, i.reason, { before });
    ctx.audit(actor, 'job.update', 'job', id, { reason: i.reason, before });
  });
  ctx.notify('jobs');
  return jobDto(ctx, id);
}

// ---------- tiến độ (BR-06, BR-10)
export function changeStatus(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof JobStatusInput>): JobDto {
  requirePerm(actor, 'job.work');
  ctx.db.tx(() => {
    const job = load(ctx, id);
    expectStatus(job, i.from);
    if (!JOB_FLOW[i.from].includes(i.to)) throw badRequest(`Không chuyển được từ ${JOB_STATUS_LABELS[i.from]} sang ${JOB_STATUS_LABELS[i.to]}`);
    if (i.to === 'ready') {
      if (i.notRepaired) {
        // BR-10: không sửa được / khách thôi sửa: vật tư đã xuất phải hoàn kho trước
        const issued = ctx.db.get<Row>('SELECT COUNT(*) AS n FROM job_lines WHERE job_id = ? AND issued_qty > 0', id)!.n as number;
        if (issued) throw badRequest('Hoàn vật tư đã xuất về kho trước khi báo không sửa được');
        ctx.db.run("UPDATE job_lines SET state = 'declined', decided_by = ?, decided_at = ? WHERE job_id = ? AND state <> 'declined'", actor.userId, ctx.now(), id);
        ctx.db.run("UPDATE jobs SET result = 'not_repaired' WHERE id = ?", id);
      } else {
        if (i.from !== 'checking') throw badRequest('Phải qua bước kiểm tra trước khi chờ nghiệm thu');
        const pending = ctx.db.get<Row>("SELECT COUNT(*) AS n FROM job_lines WHERE job_id = ? AND state = 'pending'", id)!.n as number;
        if (pending) throw badRequest('Còn hạng mục chờ khách duyệt');
        const approved = ctx.db.get<Row>("SELECT COUNT(*) AS n FROM job_lines WHERE job_id = ? AND state = 'approved'", id)!.n as number;
        if (!approved) throw badRequest('Chưa có hạng mục nào được duyệt; báo không sửa được nếu khách không sửa');
        const short = ctx.db.get<Row>("SELECT name FROM job_lines WHERE job_id = ? AND state = 'approved' AND kind = 'part' AND issued_qty < qty LIMIT 1", id);
        if (short) throw badRequest(`Vật tư ${short.name} chưa xuất đủ kho`);
        ctx.db.run("UPDATE jobs SET result = 'repaired' WHERE id = ?", id);
      }
    }
    if (i.from === 'ready') ctx.db.run('UPDATE jobs SET result = NULL WHERE id = ?', id);
    setStatus(ctx, actor, job, i.to, 'status', i.note, i.notRepaired ? { notRepaired: true } : undefined);
  });
  ctx.notify('jobs');
  return jobDto(ctx, id);
}

// ---------- báo giá (BR-08), bảo hành (BR-19)
export function quote(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof QuoteInput>): JobDto {
  requirePerm(actor, 'job.work');
  const canPrice = roleCan(actor.role, 'job.price');
  const shop = getShop(ctx);
  ctx.db.tx(() => {
    const job = load(ctx, id);
    expectStatus(job, i.from);
    if (!QUOTABLE.includes(job.status)) throw badRequest(`Không lập báo giá ở trạng thái ${JOB_STATUS_LABELS[job.status as JobStatus]}`);
    const now = ctx.now();
    const round = (job.quote_round as number) + (i.lines.length ? 1 : 0);
    const priced = i.lines.map((l, k) => {
      let name = l.name;
      let catalogPrice: number | null = null;
      let warrantyDays = l.warrantyDays;
      if (l.kind === 'part') {
        if (!l.partId) throw badRequest('Chọn vật tư từ kho');
        const p = ctx.db.get<Row>('SELECT * FROM parts WHERE id = ?', l.partId);
        if (!p) throw notFound('Vật tư');
        if (!p.active) throw badRequest(`Vật tư ${p.name} đã ngừng dùng`);
        name = p.name;
        catalogPrice = p.price;
        warrantyDays ??= p.warranty_days;
      } else if (l.serviceId) {
        const sv = ctx.db.get<Row>('SELECT * FROM services WHERE id = ?', l.serviceId);
        if (!sv) throw notFound('Công việc');
        if (!sv.active) throw badRequest(`Công việc ${sv.name} đã ngừng`);
        name = l.name || sv.name;
        catalogPrice = sv.price;
        warrantyDays ??= sv.warranty_days;
      } else {
        if (!name) throw badRequest('Nhập tên công việc');
        if (l.price === undefined) throw badRequest(`Nhập giá cho ${name}`);
        warrantyDays ??= shop.laborWarrantyDays;
      }
      let price = l.price ?? catalogPrice ?? 0;
      let underWarranty = false;
      if (l.warrantyLineId) {
        if (!job.warranty_of) throw badRequest('Chỉ phiếu bảo hành mới chọn hạng mục bảo hành');
        const ol = ctx.db.get<Row>("SELECT * FROM job_lines WHERE id = ? AND job_id = ? AND state = 'approved'", l.warrantyLineId, job.warranty_of);
        if (!ol) throw notFound('Hạng mục trên phiếu gốc');
        // BR-19: còn hạn thì miễn phí; hết hạn thì tính như thường
        if (ol.warranty_until && ol.warranty_until >= now) {
          price = 0;
          underWarranty = true;
        }
      }
      if (!underWarranty && catalogPrice !== null && price !== catalogPrice && !canPrice) throw forbidden('Bạn không có quyền sửa giá trên báo giá');
      let staffId: string | null = null;
      if (l.kind === 'labor') {
        staffId = l.staffId ?? job.tech_staff_id ?? null;
        if (staffId) techStaff(ctx, staffId);
      }
      return { ...l, name, price, amount: price * l.qty, warrantyDays: warrantyDays ?? 0, underWarranty, staffId, sort: k };
    });
    const fee = i.inspectionFee ?? (job.inspection_fee as number);
    const discount = i.discount ?? (job.discount as number);
    const discountReason = i.discountReason ?? (job.discount_reason as string);
    const approved = money(ctx, id).approved;
    const newTotal = approved + priced.reduce((a, x) => a + x.amount, 0);
    if ((discount !== job.discount || fee !== job.inspection_fee) && !canPrice) throw forbidden('Bạn không có quyền giảm giá hoặc đổi phí khảo sát');
    if (discount > 0 && !discountReason) throw badRequest('Nhập lý do giảm giá');
    if (discount > newTotal) throw badRequest('Giảm giá lớn hơn tiền báo giá');
    // Dòng chờ duyệt cũ được thay bằng báo giá mới; dòng đã duyệt / từ chối giữ nguyên
    ctx.db.run("DELETE FROM job_lines WHERE job_id = ? AND state = 'pending'", id);
    for (const l of priced) {
      ctx.db.run(
        `INSERT INTO job_lines(id, job_id, kind, part_id, service_id, name, qty, price, amount, state, round, staff_id, warranty_days, under_warranty, warranty_line_id, sort, created_at)
         VALUES (?,?,?,?,?,?,?,?,?,'pending',?,?,?,?,?,?,?)`,
        uuidv7(),
        id,
        l.kind,
        l.kind === 'part' ? l.partId : null,
        l.kind === 'labor' ? l.serviceId : null,
        l.name,
        l.qty,
        l.price,
        l.amount,
        round,
        l.staffId,
        l.warrantyDays,
        l.underWarranty ? 1 : 0,
        l.warrantyLineId,
        l.sort,
        now,
      );
    }
    ctx.db.run(
      'UPDATE jobs SET diagnosis = ?, quote_round = ?, inspection_fee = ?, discount = ?, discount_reason = ?, updated_by = ?, updated_at = ? WHERE id = ?',
      i.diagnosis,
      round,
      fee,
      discount,
      discountReason,
      actor.userId,
      now,
      id,
    );
    const note = priced.length ? `Báo giá lần ${round}: ${priced.reduce((a, x) => a + x.amount, 0).toLocaleString('vi-VN')} đ` : 'Cập nhật chẩn đoán';
    if (priced.length && job.status !== 'quoted') setStatus(ctx, actor, job, 'quoted', 'quote', note, { lines: priced.length });
    else event(ctx, actor, id, 'quote', job.status, job.status, note);
    if (discount !== job.discount) ctx.audit(actor, 'job.discount', 'job', id, { before: job.discount, after: discount, reason: discountReason });
  });
  ctx.notify('jobs');
  return jobDto(ctx, id);
}

/** BR-09, BR-10: khách duyệt từng hạng mục. Duyệt xong mới được xuất vật tư và làm. */
export function approve(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof ApproveInput>): JobDto {
  requirePerm(actor, 'job.approve');
  ctx.db.tx(() => {
    const job = load(ctx, id);
    expectStatus(job, 'quoted');
    const pending = ctx.db.all<Row>("SELECT id FROM job_lines WHERE job_id = ? AND state = 'pending'", id).map((r) => r.id as string);
    const decided = new Set([...i.approve, ...i.decline]);
    if (i.approve.some((x) => i.decline.includes(x))) throw badRequest('Một hạng mục không thể vừa duyệt vừa từ chối');
    for (const x of decided) if (!pending.includes(x)) throw notFound('Hạng mục chờ duyệt');
    if (pending.some((x) => !decided.has(x))) throw badRequest('Ghi nhận duyệt hoặc từ chối cho mọi hạng mục');
    const now = ctx.now();
    for (const x of i.approve) ctx.db.run("UPDATE job_lines SET state = 'approved', decided_by = ?, decided_at = ? WHERE id = ?", actor.userId, now, x);
    for (const x of i.decline) ctx.db.run("UPDATE job_lines SET state = 'declined', decided_by = ?, decided_at = ? WHERE id = ?", actor.userId, now, x);
    const m = money(ctx, id);
    if (job.discount > m.approved) ctx.db.run('UPDATE jobs SET discount = ? WHERE id = ?', m.approved, id);
    const meta = { channel: i.channel, approved: i.approve.length, declined: i.decline.length };
    const note = i.note || `Duyệt ${i.approve.length}, từ chối ${i.decline.length}`;
    // Đếm dòng, không đếm tiền: phiếu bảo hành có dòng được duyệt giá 0 vẫn là sửa
    if (!i.approve.length && !ctx.db.get("SELECT 1 FROM job_lines WHERE job_id = ? AND state = 'approved' LIMIT 1", id)) {
      // Khách từ chối toàn bộ: không sửa, chờ nghiệm thu, thu phí khảo sát
      ctx.db.run("UPDATE jobs SET result = 'not_repaired' WHERE id = ?", id);
      setStatus(ctx, actor, job, 'ready', 'approve', note, meta);
    } else {
      const short = ctx.db.get<Row>(
        "SELECT 1 FROM job_lines l JOIN parts p ON p.id = l.part_id WHERE l.job_id = ? AND l.state = 'approved' AND l.kind = 'part' AND l.qty - l.issued_qty > p.stock LIMIT 1",
        id,
      );
      setStatus(ctx, actor, job, short ? 'waiting_parts' : 'working', 'approve', note, meta);
    }
  });
  ctx.notify('jobs');
  return jobDto(ctx, id);
}

// ---------- phân thợ (BR-14)
export function assign(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof AssignInput>): JobDto {
  requirePerm(actor, 'job.assign');
  const s = techStaff(ctx, i.techStaffId);
  ctx.db.tx(() => {
    const job = load(ctx, id);
    assertNotFinal(job);
    if (job.tech_staff_id === i.techStaffId) return;
    ctx.db.run('UPDATE jobs SET tech_staff_id = ?, updated_by = ?, updated_at = ? WHERE id = ?', i.techStaffId, actor.userId, ctx.now(), id);
    // Dòng công của thợ cũ (chưa nghiệm thu) chuyển sang thợ mới
    if (job.tech_staff_id)
      ctx.db.run("UPDATE job_lines SET staff_id = ? WHERE job_id = ? AND kind = 'labor' AND staff_id = ? AND state <> 'declined'", i.techStaffId, id, job.tech_staff_id);
    else ctx.db.run("UPDATE job_lines SET staff_id = ? WHERE job_id = ? AND kind = 'labor' AND staff_id IS NULL", i.techStaffId, id);
    event(ctx, actor, id, 'assign', null, null, i.note || s.name, { from: job.tech_staff_id, to: i.techStaffId });
  });
  ctx.notify('jobs');
  return jobDto(ctx, id);
}

// ---------- vật tư theo phiếu (BR-11, BR-12)
export function issuePart(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof IssuePartInput>): JobDto {
  requirePerm(actor, 'part.issue');
  if (ctx.db.get('SELECT 1 FROM stock_moves WHERE client_key = ?', i.clientKey)) return jobDto(ctx, id);
  ctx.db.tx(() => {
    const job = load(ctx, id);
    assertNotFinal(job);
    if (!['waiting_parts', 'working', 'checking'].includes(job.status)) throw badRequest('Chỉ xuất vật tư khi khách đã duyệt và phiếu đang làm');
    const line = ctx.db.get<Row>('SELECT * FROM job_lines WHERE id = ? AND job_id = ?', i.lineId, id);
    if (!line || line.kind !== 'part') throw notFound('Dòng vật tư');
    if (line.state !== 'approved') throw badRequest('Hạng mục chưa được khách duyệt');
    if (line.issued_qty + i.qty > line.qty) throw badRequest(`Chỉ còn ${line.qty - line.issued_qty} cần xuất cho ${line.name}`);
    const p = ctx.db.get<Row>('SELECT * FROM parts WHERE id = ?', line.part_id)!;
    if (p.stock < i.qty) throw conflict('OUT_OF_STOCK', `Không đủ tồn kho ${p.name}: còn ${p.stock}`);
    const now = ctx.now();
    ctx.db.run('UPDATE parts SET stock = stock - ?, updated_at = ? WHERE id = ?', i.qty, now, p.id);
    ctx.db.run('UPDATE job_lines SET issued_qty = issued_qty + ?, cost = cost + ? WHERE id = ?', i.qty, i.qty * p.cost, line.id);
    ctx.db.run(
      "INSERT INTO stock_moves(id, part_id, kind, qty, unit_cost, job_id, line_id, note, client_key, created_by, created_at) VALUES (?,?,'issue',?,?,?,?,?,?,?,?)",
      uuidv7(),
      p.id,
      -i.qty,
      p.cost,
      id,
      line.id,
      job.code,
      i.clientKey,
      actor.userId,
      now,
    );
    event(ctx, actor, id, 'issue', null, null, `${p.name} × ${i.qty}`, { partId: p.id, qty: i.qty, cost: p.cost });
    // Đủ vật tư thì tự chuyển Chờ vật tư → Đang làm
    if (job.status === 'waiting_parts') {
      const left = ctx.db.get<Row>("SELECT COUNT(*) AS n FROM job_lines WHERE job_id = ? AND state = 'approved' AND kind = 'part' AND issued_qty < qty", id)!.n as number;
      if (!left) setStatus(ctx, actor, job, 'working', 'status', 'Đủ vật tư');
    }
  });
  ctx.notify('jobs', 'stock');
  return jobDto(ctx, id);
}

/** Hoàn kho phần vật tư đã xuất của một dòng (vật tư thừa, lắp không vừa, khách thôi sửa) (BR-12). */
function returnLine(ctx: AppContext, actor: Actor, job: Row, line: Row, qty: number, reason: string): void {
  const p = ctx.db.get<Row>('SELECT * FROM parts WHERE id = ?', line.part_id)!;
  const back = Math.round((line.cost * qty) / line.issued_qty);
  const unit = Math.round(back / qty);
  const now = ctx.now();
  ctx.db.run('UPDATE parts SET stock = stock + ?, cost = ?, updated_at = ? WHERE id = ?', qty, movingAverageCost(p.stock, p.cost, qty, unit), now, p.id);
  ctx.db.run('UPDATE job_lines SET issued_qty = issued_qty - ?, cost = cost - ? WHERE id = ?', qty, back, line.id);
  ctx.db.run(
    "INSERT INTO stock_moves(id, part_id, kind, qty, unit_cost, job_id, line_id, note, created_by, created_at) VALUES (?,?,'return',?,?,?,?,?,?,?)",
    uuidv7(),
    p.id,
    qty,
    unit,
    job.id,
    line.id,
    `${job.code}: ${reason}`,
    actor.userId,
    now,
  );
  event(ctx, actor, job.id, 'return', null, null, `${p.name} × ${qty}: ${reason}`, { partId: p.id, qty });
}

export function returnPart(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof ReturnPartInput>): JobDto {
  requirePerm(actor, 'part.issue');
  ctx.db.tx(() => {
    const job = load(ctx, id);
    assertNotFinal(job);
    const line = ctx.db.get<Row>('SELECT * FROM job_lines WHERE id = ? AND job_id = ?', i.lineId, id);
    if (!line || line.kind !== 'part') throw notFound('Dòng vật tư');
    if (i.qty > line.issued_qty) throw badRequest(`Dòng này mới xuất ${line.issued_qty}`);
    returnLine(ctx, actor, job, line, i.qty, i.reason);
  });
  ctx.notify('jobs', 'stock');
  return jobDto(ctx, id);
}

// ---------- tiền (BR-16, BR-17, BR-18)
/** BR-33: tiền mặt KTV thu tại nhà khách ghi tên KTV; chỉ vào quỹ khi KTV nộp lại. */
function collector(ctx: AppContext, method: string, staffId: string | null): string | null {
  if (!staffId) return null;
  if (method !== 'cash') throw badRequest('Chỉ tiền mặt mới ghi KTV thu hộ');
  techStaff(ctx, staffId);
  return staffId;
}

export function addPayment(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof PaymentInput>): JobDto {
  requirePerm(actor, 'job.accept');
  if (ctx.db.get('SELECT 1 FROM job_payments WHERE client_key = ?', i.clientKey)) return jobDto(ctx, id);
  ctx.db.tx(() => {
    const job = load(ctx, id);
    assertNotFinal(job);
    const m = money(ctx, id);
    if (m.approved > 0 && m.paid + i.amount > dueOf(ctx, job)) throw badRequest('Tiền thu vượt số phải trả');
    const day = shopDay(ctx);
    ctx.db.run(
      "INSERT INTO job_payments(id, job_id, kind, method, amount, note, day, collector_staff_id, client_key, created_by, created_at) VALUES (?,?,'deposit',?,?,?,?,?,?,?,?)",
      uuidv7(),
      id,
      i.method,
      i.amount,
      i.note,
      day,
      collector(ctx, i.method, i.collectorStaffId),
      i.clientKey,
      actor.userId,
      ctx.now(),
    );
    event(ctx, actor, id, 'payment', null, null, i.note || 'Thu trước', { amount: i.amount, method: i.method, collector: i.collectorStaffId });
  });
  ctx.notify('jobs');
  return jobDto(ctx, id);
}

/** Hoàn tiền: chứng từ điều chỉnh liên kết phiếu, cả với phiếu đã nghiệm thu (BR-18). */
export function refund(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof RefundInput>): JobDto {
  requirePerm(actor, 'job.cancel');
  if (ctx.db.get('SELECT 1 FROM job_payments WHERE client_key = ?', i.clientKey)) return jobDto(ctx, id);
  ctx.db.tx(() => {
    const job = load(ctx, id);
    if (job.status === 'cancelled') throw conflict('CANCELLED', 'Phiếu đã hủy');
    const day = shopDay(ctx);
    assertOpen(ctx, day);
    if (i.amount > money(ctx, id).paid) throw badRequest('Số tiền hoàn lớn hơn số khách đã trả');
    insertRefund(ctx, actor, id, i.method, i.amount, i.reason, day, i.clientKey);
    ctx.audit(actor, 'job.refund', 'job', id, { amount: i.amount, reason: i.reason });
  });
  ctx.notify('jobs');
  return jobDto(ctx, id);
}

function insertRefund(ctx: AppContext, actor: Actor, jobId: string, method: string, amount: number, reason: string, day: string, key: string | null): void {
  ctx.db.run(
    "INSERT INTO job_payments(id, job_id, kind, method, amount, note, day, client_key, created_by, created_at) VALUES (?,?,'refund',?,?,?,?,?,?,?)",
    uuidv7(),
    jobId,
    method,
    amount,
    reason,
    day,
    key,
    actor.userId,
    ctx.now(),
  );
  event(ctx, actor, jobId, 'refund', null, null, reason, { amount, method });
}

/** BR-16: nghiệm thu có tên người ký phía khách, thu đủ, chốt hoa hồng thợ, tính hạn bảo hành từng hạng mục. */
export function accept(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof AcceptInput>): JobDto {
  requirePerm(actor, 'job.accept');
  if (ctx.db.get("SELECT 1 FROM job_events WHERE job_id = ? AND kind = 'accept' AND json_extract(meta_json, '$.clientKey') = ?", id, i.clientKey)) return jobDto(ctx, id);
  ctx.db.tx(() => {
    const job = load(ctx, id);
    expectStatus(job, 'ready');
    // BR-34: giờ công chốt khi KTV check-out, nên lượt đang làm phải check-out trước
    if (ctx.db.get("SELECT 1 FROM visits WHERE job_id = ? AND status = 'in_progress'", id)) throw conflict('VISIT_OPEN', 'KTV chưa check-out lượt đang làm');
    const now = ctx.now();
    const day = shopDay(ctx, now);
    assertOpen(ctx, day);
    const m = money(ctx, id);
    const due = jobDue(m.approved, job.discount, job.inspection_fee);
    const balance = due - m.paid;
    const paying = i.payments.reduce((a, p) => a + p.amount, 0);
    if (paying !== Math.max(balance, 0)) throw badRequest(`Tiền thu phải bằng số còn phải trả: ${Math.max(balance, 0).toLocaleString('vi-VN')} đ`);
    for (const p of i.payments.filter((x) => x.amount > 0))
      ctx.db.run(
        "INSERT INTO job_payments(id, job_id, kind, method, amount, note, day, collector_staff_id, created_by, created_at) VALUES (?,?,'payment',?,?,'Thu khi nghiệm thu',?,?,?,?)",
        uuidv7(),
        id,
        p.method,
        p.amount,
        day,
        collector(ctx, p.method, p.collectorStaffId),
        actor.userId,
        now,
      );
    if (balance < 0) insertRefund(ctx, actor, id, i.refundMethod, -balance, 'Trả lại tiền thừa khi nghiệm thu', day, null);
    // Chốt giảm giá, hoa hồng và hạn bảo hành từng dòng đã duyệt
    const lines = ctx.db.all<Row>("SELECT * FROM job_lines WHERE job_id = ? AND state = 'approved' ORDER BY round, sort", id);
    const shares = splitDiscount(
      lines.map((l) => l.amount as number),
      job.discount,
    );
    lines.forEach((l, k) => {
      let commission = 0;
      if (l.kind === 'labor' && l.staff_id) {
        const rate = l.service_id
          ? (ctx.db.get<Row>('SELECT kind, value FROM staff_service_rates WHERE staff_id = ? AND service_id = ?', l.staff_id, l.service_id) ??
            ctx.db.get<Row>('SELECT commission_kind AS kind, commission_value AS value FROM services WHERE id = ?', l.service_id))
          : null;
        if (rate) commission = lineCommission(rate.kind, rate.value, l.amount - shares[k]!, l.qty);
      }
      const until = job.result === 'repaired' && l.warranty_days > 0 ? now + l.warranty_days * DAY_MS : null;
      ctx.db.run('UPDATE job_lines SET discount_share = ?, commission = ?, warranty_until = ? WHERE id = ?', shares[k]!, commission, until, l.id);
    });
    // Lượt đã hẹn mà không cần nữa thì hủy theo phiếu
    ctx.db.run("UPDATE visits SET status = 'cancelled', cancel_reason = 'Phiếu đã nghiệm thu', updated_by = ?, updated_at = ? WHERE job_id = ? AND status = 'planned'", actor.userId, now, id);
    ctx.db.run(
      `UPDATE jobs SET status = 'done', status_at = ?, due = ?, done_at = ?, done_day = ?, done_by = ?, signer_name = ?, signer_phone = ?,
       old_parts_returned = ?, updated_by = ?, updated_at = ? WHERE id = ?`,
      now,
      due,
      now,
      day,
      actor.userId,
      i.signerName,
      i.signerPhone,
      i.oldPartsReturned ? 1 : 0,
      actor.userId,
      now,
      id,
    );
    event(ctx, actor, id, 'accept', 'ready', 'done', i.note || `Người nghiệm thu: ${i.signerName}`, { clientKey: i.clientKey, due, paid: m.paid + paying });
    ctx.audit(actor, 'job.accept', 'job', id, { due });
  });
  ctx.notify('jobs');
  return jobDto(ctx, id);
}

/** BR-20, BR-12, BR-17: hủy phiếu trước khi nghiệm thu, hủy lịch hẹn, tự hoàn vật tư, hoàn tiền đã thu. */
export function cancelJob(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof JobCancelInput>): JobDto {
  requirePerm(actor, 'job.cancel');
  ctx.db.tx(() => {
    const job = load(ctx, id);
    assertNotFinal(job);
    if (ctx.db.get("SELECT 1 FROM visits WHERE job_id = ? AND status = 'in_progress'", id)) throw conflict('VISIT_OPEN', 'KTV đang làm tại nhà khách, check-out trước khi hủy phiếu');
    if (ctx.db.get('SELECT 1 FROM job_payments WHERE job_id = ? AND collector_staff_id IS NOT NULL AND remit_id IS NULL LIMIT 1', id))
      throw conflict('COD_HELD', 'KTV chưa nộp tiền thu hộ của phiếu này, nhận tiền nộp trước khi hủy');
    ctx.db.run("UPDATE visits SET status = 'cancelled', cancel_reason = ?, updated_by = ?, updated_at = ? WHERE job_id = ? AND status = 'planned'", `Hủy phiếu: ${i.reason}`, actor.userId, ctx.now(), id);
    for (const l of ctx.db.all<Row>('SELECT * FROM job_lines WHERE job_id = ? AND issued_qty > 0', id)) returnLine(ctx, actor, job, l, l.issued_qty, 'Hủy phiếu');
    const paid = money(ctx, id).paid;
    if (paid > 0) {
      const day = shopDay(ctx);
      assertOpen(ctx, day);
      insertRefund(ctx, actor, id, i.refundMethod, paid, `Hủy phiếu: ${i.reason}`, day, null);
    }
    const now = ctx.now();
    ctx.db.run(
      "UPDATE jobs SET status = 'cancelled', status_at = ?, cancelled_by = ?, cancelled_at = ?, cancel_reason = ?, updated_by = ?, updated_at = ? WHERE id = ?",
      now,
      actor.userId,
      now,
      i.reason,
      actor.userId,
      now,
      id,
    );
    event(ctx, actor, id, 'cancel', job.status, 'cancelled', i.reason, { refunded: paid });
    ctx.audit(actor, 'job.cancel', 'job', id, { reason: i.reason, refunded: paid });
  });
  ctx.notify('jobs', 'stock');
  return jobDto(ctx, id);
}

export function addNote(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof NoteInput>): JobDto {
  requirePerm(actor, 'job.view');
  load(ctx, id);
  ctx.db.tx(() => event(ctx, actor, id, 'note', null, null, i.note));
  ctx.notify('jobs');
  return jobDto(ctx, id);
}

// ---------- ảnh tình trạng (BR-05)
export function addPhoto(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof PhotoInput>): JobDto {
  requirePerm(actor, 'job.view');
  const job = load(ctx, id);
  if (job.status === 'cancelled') throw conflict('CANCELLED', 'Phiếu đã hủy');
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(i.dataUrl);
  if (!m) throw badRequest('Ảnh phải là JPEG, PNG hoặc WebP');
  const buf = Buffer.from(m[2]!, 'base64');
  if (buf.length > MAX_PHOTO_BYTES) throw badRequest('Ảnh quá lớn');
  const n = ctx.db.get<Row>('SELECT COUNT(*) AS n FROM job_photos WHERE job_id = ?', id)!.n as number;
  if (n >= MAX_PHOTOS) throw badRequest(`Mỗi phiếu tối đa ${MAX_PHOTOS} ảnh`);
  ctx.db.tx(() => {
    ctx.db.run('INSERT INTO job_photos(id, job_id, kind, mime, data, caption, created_by, created_at) VALUES (?,?,?,?,?,?,?,?)', uuidv7(), id, i.kind, m[1]!, buf, i.caption, actor.userId, ctx.now());
    event(ctx, actor, id, 'photo', null, null, i.caption);
  });
  ctx.notify('jobs');
  return jobDto(ctx, id);
}

export function getPhoto(ctx: AppContext, actor: Actor, jobId: string, photoId: string): { mime: string; data: Buffer } {
  requirePerm(actor, 'job.view');
  const r = ctx.db.get<Row>('SELECT mime, data FROM job_photos WHERE id = ? AND job_id = ?', photoId, jobId);
  if (!r) throw notFound('Ảnh');
  return { mime: r.mime, data: Buffer.from(r.data as Uint8Array) };
}

// ---------- tra cứu bảo hành (BR-19)
export function warrantyLookup(ctx: AppContext, actor: Actor, q: string): WarrantyLookupDto {
  requirePerm(actor, 'job.view');
  const s = q.trim();
  if (s.length < 3) return { jobs: [] };
  const digits = s.replace(/\D/g, '');
  const rows = ctx.db.all<Row>(
    `${LIST_SQL} WHERE j.status = 'done' AND (j.code LIKE ? COLLATE NOCASE OR j.serial LIKE ? OR j.address LIKE ? COLLATE NOCASE ${digits.length >= 3 ? 'OR c.phone LIKE ?' : ''}) ORDER BY j.done_at DESC LIMIT 20`,
    `%${s}%`,
    `%${s}%`,
    `%${s}%`,
    ...(digits.length >= 3 ? [`%${digits}%`] : []),
  );
  const now = ctx.now();
  return {
    jobs: rows.map((r) => ({
      ...listItem(ctx, r),
      lines: ctx.db
        .all<Row>("SELECT id, name, warranty_until FROM job_lines WHERE job_id = ? AND state = 'approved' ORDER BY round, sort", r.id)
        .map((l) => ({ id: l.id, name: l.name, warrantyUntil: l.warranty_until ?? null, active: !!l.warranty_until && l.warranty_until >= now })),
    })),
  };
}

/** Phiếu của một khách (lịch sử sửa chữa, bảo dưỡng). */
export function jobsOfCustomer(ctx: AppContext, customerId: string): JobListItemDto[] {
  return ctx.db.all<Row>(`${LIST_SQL} WHERE j.customer_id = ? ORDER BY j.created_at DESC LIMIT 100`, customerId).map((r) => listItem(ctx, r));
}

export { isFinal };
