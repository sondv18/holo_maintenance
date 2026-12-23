// SPDX-License-Identifier: GPL-3.0-or-later
// ĐIỀU PHỐI (docs/02-dac-ta.md mục 4b): lượt đến nhà khách, phân đội KTV chống trùng lịch (tính cả thời gian di chuyển),
// gợi ý KTV theo kỹ năng / khu vực / tải việc, check-in / check-out, giờ công, tiền KTV thu hộ (COD).
// Khuôn điều phối cho HOLO Cleaning, Moving: mọi thứ về lịch nằm ở file này và shared/dispatch.ts.
import type { z } from 'zod';
import {
  BUSY_VISIT,
  MAX_VISIT_MS,
  VISIT_KIND_LABELS,
  laborMinutes,
  laborPay,
  rankSuggestions,
  roleCan,
  type CheckInInput,
  type CheckOutInput,
  type CodDto,
  type LaborEditInput,
  type RemitInput,
  type ScheduleDto,
  type ScheduleQuery,
  type SuggestQuery,
  type TechSuggestionDto,
  type VisitCancelInput,
  type VisitDto,
  type VisitInput,
  type VisitResultDto,
  type VisitUpdateInput,
} from '@maintenance/shared';
import type { Actor, AppContext } from '../core/context.ts';
import type { Row } from '../db/database.ts';
import { badRequest, conflict, forbidden, notFound } from '../core/errors.ts';
import { uuidv7 } from '../core/ids.ts';
import { requirePerm } from './perm.ts';
import { getShop, shopDateTime, shopDay } from './shop.ts';
import { assertOpen } from './payroll.ts';
import { assertNotFinal, event, load, setStatus, techStaff, unscheduledJobs } from './jobs.ts';

const DAY_MS = 86_400_000;
const busy = BUSY_VISIT.map((s) => `'${s}'`).join(',');

// ---------- đọc
const VISIT_SQL = `SELECT v.*, j.code AS job_code, j.status AS job_status, j.address, j.device, j.priority,
  c.name AS c_name, c.phone AS c_phone, a.name AS area_name, k.name AS skill_name
  FROM visits v JOIN jobs j ON j.id = v.job_id JOIN customers c ON c.id = j.customer_id
  LEFT JOIN areas a ON a.id = j.area_id LEFT JOIN skills k ON k.id = j.skill_id`;

function toDtos(ctx: AppContext, rows: Row[]): VisitDto[] {
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id as string);
  const team = ctx.db.all<Row>(
    `SELECT vs.*, s.name FROM visit_staff vs JOIN staff s ON s.id = vs.staff_id WHERE vs.visit_id IN (${ids.map(() => '?').join(',')}) ORDER BY vs.lead DESC, s.name`,
    ...ids,
  );
  const now = ctx.now();
  return rows.map((r) => ({
    id: r.id,
    jobId: r.job_id,
    jobCode: r.job_code,
    jobStatus: r.job_status,
    kind: r.kind,
    status: r.status,
    startAt: r.start_at,
    endAt: r.end_at,
    checkinAt: r.checkin_at ?? null,
    checkoutAt: r.checkout_at ?? null,
    note: r.note,
    resultNote: r.result_note,
    cancelReason: r.cancel_reason ?? null,
    customerName: r.c_name,
    customerPhone: r.c_phone,
    address: r.address,
    areaName: r.area_name ?? '',
    skillName: r.skill_name ?? '',
    device: r.device,
    priority: r.priority,
    late: r.status === 'planned' && r.start_at < now,
    staff: team
      .filter((t) => t.visit_id === r.id)
      .map((t) => ({ staffId: t.staff_id, name: t.name, lead: !!t.lead, minutes: t.minutes, rate: t.rate, pay: t.pay })),
  }));
}

export function visitDto(ctx: AppContext, id: string): VisitDto {
  const r = ctx.db.get<Row>(`${VISIT_SQL} WHERE v.id = ?`, id);
  if (!r) throw notFound('Lịch hẹn');
  return toDtos(ctx, [r])[0]!;
}

export function visitsOfJob(ctx: AppContext, actor: Actor, jobId: string): VisitDto[] {
  requirePerm(actor, 'job.view');
  return toDtos(ctx, ctx.db.all<Row>(`${VISIT_SQL} WHERE v.job_id = ? ORDER BY v.start_at`, jobId));
}

// ---------- chống trùng lịch (BR-31)
function bufferMs(ctx: AppContext): number {
  return getShop(ctx).travelBufferMin * 60_000;
}

/** Lượt khác của KTV còn chiếm lịch và chạm khoảng [start, end) khi cộng thời gian di chuyển. */
function conflictOf(ctx: AppContext, staffId: string, start: number, end: number, excludeVisitId: string | null): Row | undefined {
  const buf = bufferMs(ctx);
  return ctx.db.get<Row>(
    `SELECT v.id, v.start_at, v.end_at, j.code FROM visits v JOIN visit_staff vs ON vs.visit_id = v.id JOIN jobs j ON j.id = v.job_id
     WHERE vs.staff_id = ? AND v.status IN (${busy}) AND v.id <> ? AND v.start_at < ? AND v.end_at > ? ORDER BY v.start_at LIMIT 1`,
    staffId,
    excludeVisitId ?? '',
    end + buf,
    start - buf,
  );
}

function checkWindow(start: number, end: number): void {
  if (end <= start) throw badRequest('Giờ kết thúc phải sau giờ bắt đầu');
  if (end - start > MAX_VISIT_MS) throw badRequest('Một lượt đến dài tối đa 12 giờ');
}

/** Kiểm tra đội đi: KTV đang làm, không trùng lịch; trả cảnh báo kỹ năng / khu vực không khớp (BR-30, BR-31). */
function checkTeam(ctx: AppContext, job: Row, staffIds: string[], lead: string | null, start: number, end: number, excludeVisitId: string | null): { lead: string; warnings: string[] } {
  const ids = [...new Set(staffIds)];
  if (lead && !ids.includes(lead)) throw badRequest('Trưởng nhóm phải nằm trong đội đi');
  const warnings: string[] = [];
  for (const sid of ids) {
    const s = techStaff(ctx, sid);
    const c = conflictOf(ctx, sid, start, end, excludeVisitId);
    if (c) throw conflict('SCHEDULE_CONFLICT', `${s.name} đã có lịch phiếu ${c.code} lúc ${shopDateTime(ctx, c.start_at as number)}`);
    if (job.skill_id && !ctx.db.get('SELECT 1 FROM staff_skills WHERE staff_id = ? AND skill_id = ?', sid, job.skill_id)) warnings.push(`${s.name} chưa có kỹ năng của việc này`);
    if (job.area_id && !ctx.db.get('SELECT 1 FROM staff_areas WHERE staff_id = ? AND area_id = ?', sid, job.area_id)) warnings.push(`${s.name} không phụ trách khu vực này`);
  }
  return { lead: lead ?? ids[0]!, warnings };
}

function writeTeam(ctx: AppContext, visitId: string, staffIds: string[], lead: string): void {
  ctx.db.run('DELETE FROM visit_staff WHERE visit_id = ?', visitId);
  for (const sid of new Set(staffIds)) ctx.db.run('INSERT INTO visit_staff(visit_id, staff_id, lead) VALUES (?,?,?)', visitId, sid, sid === lead ? 1 : 0);
}

function loadVisit(ctx: AppContext, id: string): Row {
  const v = ctx.db.get<Row>('SELECT * FROM visits WHERE id = ?', id);
  if (!v) throw notFound('Lịch hẹn');
  return v;
}

// ---------- hẹn lịch, đổi lịch, hủy lịch (BR-30 đến BR-32)
export function scheduleVisit(ctx: AppContext, actor: Actor, jobId: string, i: z.infer<typeof VisitInput>): VisitResultDto {
  requirePerm(actor, 'dispatch.manage');
  // BR-03: gửi lại cùng clientKey không tạo lượt thứ hai
  const dup = ctx.db.get<Row>('SELECT id FROM visits WHERE client_key = ?', i.clientKey);
  if (dup) return { visit: visitDto(ctx, dup.id), warnings: [] };
  checkWindow(i.startAt, i.endAt);
  const id = uuidv7();
  let warnings: string[] = [];
  ctx.db.tx(() => {
    const job = load(ctx, jobId);
    assertNotFinal(job);
    const team = checkTeam(ctx, job, i.staffIds, i.leadStaffId, i.startAt, i.endAt, null);
    warnings = team.warnings;
    const now = ctx.now();
    ctx.db.run(
      'INSERT INTO visits(id, job_id, kind, status, start_at, end_at, note, client_key, created_by, created_at, updated_by, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
      id,
      jobId,
      i.kind,
      'planned',
      i.startAt,
      i.endAt,
      i.note,
      i.clientKey,
      actor.userId,
      now,
      actor.userId,
      now,
    );
    writeTeam(ctx, id, i.staffIds, team.lead);
    if (!job.tech_staff_id) ctx.db.run('UPDATE jobs SET tech_staff_id = ? WHERE id = ?', team.lead, jobId);
    const names = ctx.db.all<Row>('SELECT s.name FROM visit_staff vs JOIN staff s ON s.id = vs.staff_id WHERE vs.visit_id = ? ORDER BY vs.lead DESC', id).map((r) => r.name);
    const note = `${VISIT_KIND_LABELS[i.kind]} ${shopDateTime(ctx, i.startAt)}: ${names.join(', ')}`;
    if (job.status === 'new') setStatus(ctx, actor, job, 'scheduled', 'visit', note, { visitId: id });
    else event(ctx, actor, jobId, 'visit', null, null, note, { visitId: id });
  });
  ctx.notify('jobs', 'schedule');
  return { visit: visitDto(ctx, id), warnings };
}

export function updateVisit(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof VisitUpdateInput>): VisitResultDto {
  requirePerm(actor, 'dispatch.manage');
  checkWindow(i.startAt, i.endAt);
  let warnings: string[] = [];
  ctx.db.tx(() => {
    const v = loadVisit(ctx, id);
    if (v.status !== 'planned') throw conflict('VISIT_STARTED', 'Chỉ đổi được lịch chưa bắt đầu');
    const job = load(ctx, v.job_id);
    assertNotFinal(job);
    const team = checkTeam(ctx, job, i.staffIds, i.leadStaffId, i.startAt, i.endAt, id);
    warnings = team.warnings;
    const before = {
      startAt: v.start_at,
      endAt: v.end_at,
      staffIds: ctx.db.all<Row>('SELECT staff_id FROM visit_staff WHERE visit_id = ?', id).map((r) => r.staff_id),
    };
    ctx.db.run('UPDATE visits SET start_at = ?, end_at = ?, note = ?, updated_by = ?, updated_at = ? WHERE id = ?', i.startAt, i.endAt, i.note, actor.userId, ctx.now(), id);
    writeTeam(ctx, id, i.staffIds, team.lead);
    event(ctx, actor, v.job_id, 'visit', null, null, `Đổi lịch sang ${shopDateTime(ctx, i.startAt)}: ${i.reason}`, { visitId: id, before });
    ctx.audit(actor, 'visit.update', 'visit', id, { reason: i.reason, before, after: { startAt: i.startAt, endAt: i.endAt, staffIds: i.staffIds } });
  });
  ctx.notify('jobs', 'schedule');
  return { visit: visitDto(ctx, id), warnings };
}

export function cancelVisit(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof VisitCancelInput>): VisitDto {
  requirePerm(actor, 'dispatch.manage');
  ctx.db.tx(() => {
    const v = loadVisit(ctx, id);
    if (v.status !== 'planned') throw conflict('VISIT_STARTED', 'Chỉ hủy được lịch chưa bắt đầu');
    ctx.db.run("UPDATE visits SET status = 'cancelled', cancel_reason = ?, updated_by = ?, updated_at = ? WHERE id = ?", i.reason, actor.userId, ctx.now(), id);
    const job = load(ctx, v.job_id);
    const left = ctx.db.get(`SELECT 1 FROM visits WHERE job_id = ? AND status IN (${busy})`, v.job_id);
    const note = `Hủy lịch ${shopDateTime(ctx, v.start_at as number)}: ${i.reason}`;
    // Không còn lịch nào thì phiếu quay về Mới nhận để điều phối lại
    if (job.status === 'scheduled' && !left) setStatus(ctx, actor, job, 'new', 'visit', note, { visitId: id });
    else event(ctx, actor, v.job_id, 'visit', null, null, note, { visitId: id });
    ctx.audit(actor, 'visit.cancel', 'visit', id, { reason: i.reason });
  });
  ctx.notify('jobs', 'schedule');
  return visitDto(ctx, id);
}

// ---------- check-in / check-out, giờ công (BR-34)
/** KTV chỉ check-in/out lượt mình có tên; quản lý, điều phối làm thay được. */
function assertOnTeam(ctx: AppContext, actor: Actor, visitId: string): void {
  if (roleCan(actor.role, 'dispatch.manage')) return;
  const me = ctx.db.get<Row>('SELECT id FROM staff WHERE user_id = ?', actor.userId);
  if (!me || !ctx.db.get('SELECT 1 FROM visit_staff WHERE visit_id = ? AND staff_id = ?', visitId, me.id)) throw forbidden('Bạn không có tên trong đội đi lượt này');
}

export function checkIn(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof CheckInInput>): VisitDto {
  requirePerm(actor, 'visit.work');
  ctx.db.tx(() => {
    const v = loadVisit(ctx, id);
    if (v.status === 'in_progress') return;
    if (v.status !== 'planned') throw conflict('VISIT_CLOSED', 'Lượt này đã xong hoặc đã hủy');
    assertOnTeam(ctx, actor, id);
    const job = load(ctx, v.job_id);
    assertNotFinal(job);
    const other = ctx.db.get<Row>(
      `SELECT j.code, s.name FROM visits o JOIN visit_staff a ON a.visit_id = o.id JOIN visit_staff b ON b.staff_id = a.staff_id AND b.visit_id = ?
       JOIN staff s ON s.id = a.staff_id JOIN jobs j ON j.id = o.job_id WHERE o.status = 'in_progress' AND o.id <> ? LIMIT 1`,
      id,
      id,
    );
    if (other) throw conflict('STILL_ON_SITE', `${other.name} chưa check-out phiếu ${other.code}`);
    const now = ctx.now();
    ctx.db.run("UPDATE visits SET status = 'in_progress', checkin_at = ?, updated_by = ?, updated_at = ? WHERE id = ?", now, actor.userId, now, id);
    ctx.db.run('UPDATE jobs SET first_checkin_at = COALESCE(first_checkin_at, ?) WHERE id = ?', now, v.job_id);
    const note = i.note || `Đến nơi (${VISIT_KIND_LABELS[v.kind as keyof typeof VISIT_KIND_LABELS]})`;
    if (job.status === 'scheduled') setStatus(ctx, actor, job, 'surveying', 'checkin', note, { visitId: id });
    else event(ctx, actor, v.job_id, 'checkin', null, null, note, { visitId: id });
  });
  ctx.notify('jobs', 'schedule');
  return visitDto(ctx, id);
}

export function checkOut(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof CheckOutInput>): VisitDto {
  requirePerm(actor, 'visit.work');
  ctx.db.tx(() => {
    const v = loadVisit(ctx, id);
    if (v.status === 'done') return;
    if (v.status !== 'in_progress') throw conflict('VISIT_NOT_STARTED', 'Lượt này chưa check-in');
    assertOnTeam(ctx, actor, id);
    const now = ctx.now();
    const day = shopDay(ctx, now);
    assertOpen(ctx, day);
    const minutes = laborMinutes(v.checkin_at as number, now);
    for (const t of ctx.db.all<Row>('SELECT vs.staff_id, s.hourly_rate FROM visit_staff vs JOIN staff s ON s.id = vs.staff_id WHERE vs.visit_id = ?', id))
      ctx.db.run('UPDATE visit_staff SET minutes = ?, rate = ?, pay = ?, day = ? WHERE visit_id = ? AND staff_id = ?', minutes, t.hourly_rate, laborPay(minutes, t.hourly_rate), day, id, t.staff_id);
    ctx.db.run("UPDATE visits SET status = 'done', checkout_at = ?, result_note = ?, updated_by = ?, updated_at = ? WHERE id = ?", now, i.resultNote, actor.userId, now, id);
    event(ctx, actor, v.job_id, 'checkout', null, null, i.resultNote || `Rời nơi làm, ${minutes} phút`, { visitId: id, minutes });
  });
  ctx.notify('jobs', 'schedule');
  return visitDto(ctx, id);
}

/** BR-34: sửa giờ công một KTV trên lượt đã xong, có lý do, không chạm kỳ lương đã chốt. */
export function editLabor(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof LaborEditInput>): VisitDto {
  requirePerm(actor, 'dispatch.manage');
  ctx.db.tx(() => {
    const v = loadVisit(ctx, id);
    if (v.status !== 'done') throw badRequest('Chỉ sửa giờ công của lượt đã xong');
    const t = ctx.db.get<Row>('SELECT * FROM visit_staff WHERE visit_id = ? AND staff_id = ?', id, i.staffId);
    if (!t) throw notFound('Kỹ thuật viên trên lượt này');
    assertOpen(ctx, t.day as string);
    ctx.db.run('UPDATE visit_staff SET minutes = ?, pay = ? WHERE visit_id = ? AND staff_id = ?', i.minutes, laborPay(i.minutes, t.rate as number), id, i.staffId);
    event(ctx, actor, v.job_id, 'checkout', null, null, `Sửa giờ công ${t.minutes} → ${i.minutes} phút: ${i.reason}`, { visitId: id, staffId: i.staffId, before: t.minutes, after: i.minutes });
    ctx.audit(actor, 'visit.labor', 'visit', id, { staffId: i.staffId, before: t.minutes, after: i.minutes, reason: i.reason });
  });
  ctx.notify('jobs', 'schedule');
  return visitDto(ctx, id);
}

// ---------- lịch điều phối, gợi ý KTV (BR-30)
function staffIdOf(ctx: AppContext, actor: Actor): string | null {
  return (ctx.db.get<Row>('SELECT id FROM staff WHERE user_id = ?', actor.userId)?.id as string) ?? null;
}

/** Lịch theo ngày của cơ sở (không phụ thuộc múi giờ máy chủ). KTV không có quyền điều phối chỉ thấy lịch của mình. */
export function schedule(ctx: AppContext, actor: Actor, q: z.infer<typeof ScheduleQuery>): ScheduleDto {
  requirePerm(actor, 'job.view');
  const dispatcher = roleCan(actor.role, 'dispatch.manage');
  if (Date.parse(q.to) - Date.parse(q.from) > 62 * DAY_MS) throw badRequest('Xem lịch tối đa 62 ngày');
  const only = dispatcher ? (q.staff ?? null) : staffIdOf(ctx, actor);
  const lo = Date.parse(`${q.from}T00:00:00Z`) - DAY_MS;
  const hi = Date.parse(`${q.to}T00:00:00Z`) + 2 * DAY_MS;
  const rows = ctx.db
    .all<Row>(
      `${VISIT_SQL} WHERE v.start_at >= ? AND v.start_at < ? AND v.status <> 'cancelled'
       ${only ? 'AND EXISTS (SELECT 1 FROM visit_staff x WHERE x.visit_id = v.id AND x.staff_id = ?)' : ''} ORDER BY v.start_at`,
      lo,
      hi,
      ...(only ? [only] : []),
    )
    .filter((r) => {
      const d = shopDay(ctx, r.start_at as number);
      return d >= q.from && d <= q.to;
    });
  const staff = ctx.db
    .all<Row>(`SELECT id, name FROM staff WHERE active = 1 AND is_tech = 1 ${only ? 'AND id = ?' : ''} ORDER BY sort, name COLLATE NOCASE`, ...(only ? [only] : []))
    .map((s) => ({
      id: s.id as string,
      name: s.name as string,
      skillIds: ctx.db.all<Row>('SELECT skill_id FROM staff_skills WHERE staff_id = ?', s.id).map((r) => r.skill_id as string),
      areaIds: ctx.db.all<Row>('SELECT area_id FROM staff_areas WHERE staff_id = ?', s.id).map((r) => r.area_id as string),
    }));
  return { from: q.from, to: q.to, staff, visits: toDtos(ctx, rows), unscheduled: dispatcher ? unscheduledJobs(ctx) : [] };
}

export function suggest(ctx: AppContext, actor: Actor, q: z.infer<typeof SuggestQuery>): TechSuggestionDto[] {
  requirePerm(actor, 'dispatch.manage');
  checkWindow(q.startAt, q.endAt);
  const job = load(ctx, q.jobId);
  const day = shopDay(ctx, q.startAt);
  const out: TechSuggestionDto[] = [];
  for (const s of ctx.db.all<Row>('SELECT id, name FROM staff WHERE active = 1 AND is_tech = 1')) {
    const c = conflictOf(ctx, s.id, q.startAt, q.endAt, q.excludeVisitId ?? null);
    const sameDay = ctx.db
      .all<Row>(
        `SELECT v.start_at, v.end_at FROM visits v JOIN visit_staff vs ON vs.visit_id = v.id WHERE vs.staff_id = ? AND v.status <> 'cancelled' AND v.start_at >= ? AND v.start_at < ?`,
        s.id,
        q.startAt - DAY_MS,
        q.startAt + DAY_MS,
      )
      .filter((v) => shopDay(ctx, v.start_at as number) === day);
    out.push({
      staffId: s.id,
      name: s.name,
      skillMatch: !job.skill_id || !!ctx.db.get('SELECT 1 FROM staff_skills WHERE staff_id = ? AND skill_id = ?', s.id, job.skill_id),
      areaMatch: !job.area_id || !!ctx.db.get('SELECT 1 FROM staff_areas WHERE staff_id = ? AND area_id = ?', s.id, job.area_id),
      free: !c,
      conflict: c ? { jobCode: c.code as string, startAt: c.start_at as number, endAt: c.end_at as number } : null,
      visitsThatDay: sameDay.length,
      minutesThatDay: sameDay.reduce((a, v) => a + Math.round(((v.end_at as number) - (v.start_at as number)) / 60_000), 0),
    });
  }
  return rankSuggestions(out);
}

// ---------- tiền KTV thu hộ (BR-33)
export function codStatus(ctx: AppContext, actor: Actor): CodDto {
  requirePerm(actor, 'cod.remit');
  const payments = ctx.db
    .all<Row>(
      `SELECT p.id, p.job_id, j.code, p.collector_staff_id, p.method, p.amount, p.created_at FROM job_payments p JOIN jobs j ON j.id = p.job_id
       WHERE p.collector_staff_id IS NOT NULL AND p.remit_id IS NULL ORDER BY p.created_at`,
    )
    .map((p) => ({ id: p.id, jobId: p.job_id, jobCode: p.code, staffId: p.collector_staff_id, method: p.method, amount: p.amount, at: p.created_at }));
  const names = new Map(ctx.db.all<Row>('SELECT id, name FROM staff').map((s) => [s.id as string, s.name as string]));
  const by = new Map<string, CodDto['staff'][number]>();
  for (const p of payments) {
    const g = by.get(p.staffId) ?? { staffId: p.staffId, name: names.get(p.staffId) ?? '', amount: 0, count: 0, oldestAt: p.at };
    g.amount += p.amount;
    g.count += 1;
    by.set(p.staffId, g);
  }
  const remits = ctx.db
    .all<Row>('SELECT r.*, u.full_name AS by_name FROM cod_remits r LEFT JOIN users u ON u.id = r.created_by ORDER BY r.created_at DESC LIMIT 50')
    .map((r) => ({ id: r.id, staffId: r.staff_id, name: names.get(r.staff_id) ?? '', amount: r.amount, day: r.day, by: r.by_name ?? null, at: r.created_at, note: r.note }));
  return { staff: [...by.values()].sort((a, b) => b.amount - a.amount), payments, remits };
}

/** KTV nộp toàn bộ tiền mặt đang giữ: số nộp phải khớp số đang thấy, lệch thì báo tải lại (máy khác vừa ghi thêm). */
export function remit(ctx: AppContext, actor: Actor, i: z.infer<typeof RemitInput>): CodDto {
  requirePerm(actor, 'cod.remit');
  if (ctx.db.get('SELECT 1 FROM cod_remits WHERE client_key = ?', i.clientKey)) return codStatus(ctx, actor);
  ctx.db.tx(() => {
    const held = ctx.db.get<Row>('SELECT COALESCE(SUM(amount), 0) AS s FROM job_payments WHERE collector_staff_id = ? AND remit_id IS NULL', i.staffId)!.s as number;
    if (!held) throw badRequest('KTV này không giữ tiền thu hộ');
    if (held !== i.amount) throw conflict('STALE', `KTV đang giữ ${held.toLocaleString('vi-VN')} đ, tải lại để xem`);
    const id = uuidv7();
    ctx.db.run('INSERT INTO cod_remits(id, staff_id, amount, day, note, client_key, created_by, created_at) VALUES (?,?,?,?,?,?,?,?)', id, i.staffId, held, shopDay(ctx), i.note, i.clientKey, actor.userId, ctx.now());
    ctx.db.run('UPDATE job_payments SET remit_id = ? WHERE collector_staff_id = ? AND remit_id IS NULL', id, i.staffId);
    ctx.audit(actor, 'cod.remit', 'staff', i.staffId, { amount: held });
  });
  ctx.notify('jobs');
  return codStatus(ctx, actor);
}
