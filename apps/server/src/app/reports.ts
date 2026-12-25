// SPDX-License-Identifier: GPL-3.0-or-later
// Báo cáo theo khoảng ngày (ngày, tuần, tháng) và xuất Excel cho báo cáo, danh sách phiếu, bảng tiền công.
import ExcelJS from 'exceljs';
import {
  JOB_STATUS_LABELS,
  PAY_METHODS,
  PAY_METHOD_LABELS,
  PRIORITIES,
  PRIORITY_LABELS,
  translate,
  type JobListItemDto,
  type Lang,
  type PayMethod,
  type Priority,
  type ReportDto,
} from '@maintenance/shared';
import type { Actor, AppContext } from '../core/context.ts';
import type { Row } from '../db/database.ts';
import { requirePerm } from './perm.ts';
import { payroll } from './payroll.ts';
import { statusCounts } from './jobs.ts';
import { getShop, shopDateTime, shopDay } from './shop.ts';

/** Check-in trễ quá ngần này so với giờ hẹn thì tính là trễ hẹn. */
const ON_TIME_GRACE_MS = 15 * 60_000;

export function report(ctx: AppContext, actor: Actor, from: string, to: string): ReportDto {
  requirePerm(actor, 'report.view');
  const q = (sql: string, ...p: (string | number)[]) => ctx.db.all<Row>(sql, ...p);
  const one = (sql: string, ...p: (string | number)[]) => ctx.db.get<Row>(sql, ...p)!;
  // Doanh thu ghi nhận ngày nghiệm thu
  const done = "j.status = 'done' AND j.done_day >= ? AND j.done_day <= ?";
  const tot = one(
    `SELECT COUNT(*) AS n, COALESCE(SUM(j.due),0) AS revenue, COALESCE(SUM(j.discount),0) AS discount,
      COALESCE(SUM(CASE WHEN j.result = 'not_repaired' THEN 1 ELSE 0 END),0) AS not_repaired,
      COALESCE(SUM(CASE WHEN NOT EXISTS (SELECT 1 FROM job_lines l WHERE l.job_id = j.id AND l.state = 'approved') THEN j.due ELSE 0 END),0) AS fees
     FROM jobs j WHERE ${done}`,
    from,
    to,
  );
  const lines = one(
    `SELECT COALESCE(SUM(CASE WHEN l.kind = 'labor' THEN l.amount - l.discount_share ELSE 0 END),0) AS labor,
      COALESCE(SUM(CASE WHEN l.kind = 'part' THEN l.amount - l.discount_share ELSE 0 END),0) AS parts,
      COALESCE(SUM(l.cost),0) AS cost, COALESCE(SUM(l.commission),0) AS commission
     FROM job_lines l JOIN jobs j ON j.id = l.job_id WHERE ${done} AND l.state = 'approved'`,
    from,
    to,
  );
  const received = one('SELECT COUNT(*) AS n FROM jobs WHERE day >= ? AND day <= ?', from, to).n as number;
  const cancelled = one("SELECT COUNT(*) AS n FROM jobs WHERE status = 'cancelled' AND cancelled_at IS NOT NULL AND day >= ? AND day <= ?", from, to).n as number;
  const refunds = one("SELECT COALESCE(SUM(amount),0) AS s FROM job_payments WHERE kind = 'refund' AND day >= ? AND day <= ?", from, to).s as number;
  // Chỉ hoàn tiền lập SAU khi nghiệm thu mới giảm lãi: tiền thừa và cọc trả lại khi hủy (không có client_key) chưa từng là doanh thu
  const lateRefunds = one(
    "SELECT COALESCE(SUM(p.amount),0) AS s FROM job_payments p JOIN jobs j ON j.id = p.job_id WHERE p.kind = 'refund' AND p.client_key IS NOT NULL AND j.status = 'done' AND p.created_at >= j.done_at AND p.day >= ? AND p.day <= ?",
    from,
    to,
  ).s as number;
  const byMethod = Object.fromEntries(PAY_METHODS.map((m) => [m, 0])) as Record<PayMethod, number>;
  for (const r of q("SELECT method, SUM(CASE WHEN kind = 'refund' THEN -amount ELSE amount END) AS s FROM job_payments WHERE day >= ? AND day <= ? GROUP BY method", from, to))
    byMethod[r.method as PayMethod] = r.s;
  const days = new Map<string, { day: string; received: number; done: number; revenue: number }>();
  const dayRow = (d: string) => days.get(d) ?? days.set(d, { day: d, received: 0, done: 0, revenue: 0 }).get(d)!;
  for (const r of q('SELECT day, COUNT(*) AS n FROM jobs WHERE day >= ? AND day <= ? GROUP BY day', from, to)) dayRow(r.day).received = r.n;
  for (const r of q(`SELECT j.done_day AS day, COUNT(*) AS n, SUM(j.due) AS rev FROM jobs j WHERE ${done} GROUP BY j.done_day`, from, to)) {
    dayRow(r.day).done = r.n;
    dayRow(r.day).revenue = r.rev;
  }
  const pay = payroll(ctx, actor, from, to);
  const visitsBy = new Map(
    q("SELECT vs.staff_id AS sid, COUNT(*) AS n FROM visit_staff vs JOIN visits v ON v.id = vs.visit_id WHERE v.status = 'done' AND vs.day >= ? AND vs.day <= ? GROUP BY vs.staff_id", from, to).map((r) => [
      r.sid as string,
      r.n as number,
    ]),
  );
  const byTech = pay.rows
    .filter((r) => r.jobs || r.revenue || r.laborMinutes)
    .map((r) => ({ staffId: r.staffId, name: r.name, jobs: r.jobs, laborRevenue: r.revenue, commission: r.commission, laborMinutes: r.laborMinutes, visits: visitsBy.get(r.staffId) ?? 0 }))
    .sort((a, b) => b.laborRevenue - a.laborRevenue || b.laborMinutes - a.laborMinutes);

  // BR-36: thời gian phản hồi = nhận yêu cầu → check-in đầu tiên, phiếu nhận trong kỳ
  const resp = q('SELECT priority, COUNT(*) AS n, AVG(first_checkin_at - created_at) AS ms FROM jobs WHERE day >= ? AND day <= ? AND first_checkin_at IS NOT NULL GROUP BY priority', from, to);
  const respAll = one('SELECT AVG(first_checkin_at - created_at) AS ms FROM jobs WHERE day >= ? AND day <= ? AND first_checkin_at IS NOT NULL', from, to).ms as number | null;
  const responseByPriority = PRIORITIES.map((p) => resp.find((r) => r.priority === p))
    .filter((r): r is Row => !!r)
    .map((r) => ({ priority: r.priority as Priority, jobs: r.n as number, avgMin: Math.round((r.ms as number) / 60_000) }));
  // Đúng hẹn: lượt có check-in trong kỳ (theo ngày hẹn)
  const lo = Date.parse(`${from}T00:00:00Z`) - 86_400_000;
  const hi = Date.parse(`${to}T00:00:00Z`) + 2 * 86_400_000;
  const checked = q('SELECT start_at, checkin_at FROM visits WHERE checkin_at IS NOT NULL AND start_at >= ? AND start_at < ?', lo, hi).filter((v) => {
    const d = shopDay(ctx, v.start_at as number);
    return d >= from && d <= to;
  });
  const onTime = checked.filter((v) => (v.checkin_at as number) <= (v.start_at as number) + ON_TIME_GRACE_MS).length;
  // Sửa lần đầu: phiếu nghiệm thu đã sửa, chỉ một lượt có check-in, chưa có phiếu bảo hành
  const ftf = one(
    `SELECT COUNT(*) AS n, COALESCE(SUM(CASE WHEN (SELECT COUNT(*) FROM visits v WHERE v.job_id = j.id AND v.checkin_at IS NOT NULL) <= 1
       AND NOT EXISTS (SELECT 1 FROM jobs w WHERE w.warranty_of = j.id) THEN 1 ELSE 0 END), 0) AS ok
     FROM jobs j WHERE ${done} AND j.result = 'repaired' AND j.warranty_of IS NULL`,
    from,
    to,
  );
  const warrantyJobs = one('SELECT COUNT(*) AS n FROM jobs WHERE warranty_of IS NOT NULL AND day >= ? AND day <= ?', from, to).n as number;
  const repeatByDevice = q(
    `SELECT o.device AS device, COUNT(*) AS warranty FROM jobs w JOIN jobs o ON o.id = w.warranty_of
     WHERE w.day >= ? AND w.day <= ? GROUP BY o.device ORDER BY warranty DESC LIMIT 15`,
    from,
    to,
  ).map((r) => ({
    device: r.device as string,
    warranty: r.warranty as number,
    jobs: one(`SELECT COUNT(*) AS n FROM jobs j WHERE ${done} AND j.device = ?`, from, to, r.device).n as number,
  }));
  const group = (col: 'skill_id' | 'area_id', table: 'skills' | 'areas') =>
    q(`SELECT COALESCE(x.name, '') AS name, COUNT(*) AS n, SUM(j.due) AS rev FROM jobs j LEFT JOIN ${table} x ON x.id = j.${col} WHERE ${done} GROUP BY x.name ORDER BY rev DESC LIMIT 30`, from, to).map((r) => ({
      name: r.name as string,
      jobs: r.n as number,
      revenue: r.rev as number,
    }));
  const topParts = q(
    `SELECT l.name, SUM(l.qty) AS qty, SUM(l.amount - l.discount_share) AS amount, SUM(l.cost) AS cost FROM job_lines l JOIN jobs j ON j.id = l.job_id
     WHERE ${done} AND l.state = 'approved' AND l.kind = 'part' GROUP BY l.name ORDER BY amount DESC LIMIT 20`,
    from,
    to,
  ).map((r) => ({ name: r.name as string, qty: r.qty as number, amount: r.amount as number, cost: r.cost as number }));
  const topLabor = q(
    `SELECT l.name, SUM(l.qty) AS qty, SUM(l.amount - l.discount_share) AS amount FROM job_lines l JOIN jobs j ON j.id = l.job_id
     WHERE ${done} AND l.state = 'approved' AND l.kind = 'labor' GROUP BY l.name ORDER BY amount DESC LIMIT 20`,
    from,
    to,
  ).map((r) => ({ name: r.name as string, qty: r.qty as number, amount: r.amount as number }));
  const lowStock = q('SELECT id, name, stock, min_stock FROM parts WHERE active = 1 AND stock <= min_stock ORDER BY stock - min_stock, name LIMIT 30').map((r) => ({
    id: r.id as string,
    name: r.name as string,
    stock: r.stock as number,
    minStock: r.min_stock as number,
  }));
  const { late: _l, unscheduled: _u, ...wip } = statusCounts(ctx);
  void _l;
  void _u;
  const cash = q('SELECT kind, category, SUM(amount) AS amount FROM cash_entries WHERE deleted_at IS NULL AND day >= ? AND day <= ? GROUP BY kind, category ORDER BY kind, amount DESC', from, to).map((r) => ({
    kind: r.kind as 'in' | 'out',
    category: r.category as string,
    amount: r.amount as number,
  }));
  const cashIn = cash.filter((c) => c.kind === 'in').reduce((a, c) => a + c.amount, 0);
  const cashOut = cash.filter((c) => c.kind === 'out').reduce((a, c) => a + c.amount, 0);
  const newCustomers = one('SELECT COUNT(*) AS n FROM customers c WHERE (SELECT MIN(j.day) FROM jobs j WHERE j.customer_id = c.id) BETWEEN ? AND ?', from, to).n as number;
  const codHeld = one('SELECT COALESCE(SUM(amount), 0) AS s FROM job_payments WHERE collector_staff_id IS NOT NULL AND remit_id IS NULL').s as number;
  const laborCost = pay.total.hourlyPay;
  const grossProfit = tot.revenue - lines.cost - lateRefunds;
  // Lãi từng phiếu: giờ công tính theo mọi lượt của phiếu (kể cả lượt trước kỳ)
  const jobProfit = q(
    `SELECT j.id, j.code, c.name AS c_name, j.device, j.due,
       COALESCE((SELECT SUM(l.cost) FROM job_lines l WHERE l.job_id = j.id), 0) AS parts_cost,
       COALESCE((SELECT SUM(l.commission) FROM job_lines l WHERE l.job_id = j.id), 0)
         + COALESCE((SELECT SUM(vs.pay) FROM visit_staff vs JOIN visits v ON v.id = vs.visit_id WHERE v.job_id = j.id), 0) AS labor
     FROM jobs j JOIN customers c ON c.id = j.customer_id WHERE ${done} ORDER BY j.done_at DESC LIMIT 300`,
    from,
    to,
  ).map((r) => ({
    id: r.id as string,
    code: r.code as string,
    customerName: r.c_name as string,
    device: r.device as string,
    revenue: r.due as number,
    partsCost: r.parts_cost as number,
    labor: r.labor as number,
    profit: (r.due as number) - (r.parts_cost as number) - (r.labor as number),
  }));
  return {
    from,
    to,
    received,
    done: tot.n,
    cancelled,
    notRepaired: tot.not_repaired,
    revenue: tot.revenue,
    laborRevenue: lines.labor,
    partsRevenue: lines.parts,
    inspectionFees: tot.fees,
    discount: tot.discount,
    partsCost: lines.cost,
    laborCost,
    grossProfit,
    refunds,
    byMethod,
    byDay: [...days.values()].sort((a, b) => a.day.localeCompare(b.day)),
    byTech,
    avgResponseMin: respAll === null ? null : Math.round(respAll / 60_000),
    responseByPriority,
    onTimeRate: checked.length ? Math.round((onTime * 1000) / checked.length) / 10 : null,
    firstTimeFixRate: ftf.n ? Math.round((ftf.ok * 1000) / ftf.n) / 10 : null,
    warrantyJobs,
    repeatByDevice,
    bySkill: group('skill_id', 'skills'),
    byArea: group('area_id', 'areas'),
    topParts,
    topLabor,
    lowStock,
    wip,
    codHeld,
    cash,
    cashIn,
    cashOut,
    commission: pay.total.commission,
    profit: grossProfit - laborCost + cashIn - cashOut,
    newCustomers,
    jobProfit,
  };
}

// ---------- Excel
const MONEY = '#,##0';

function sheet(wb: ExcelJS.Workbook, name: string, title: string, head: string[], rows: (string | number)[][], moneyCols: number[]) {
  const ws = wb.addWorksheet(name.slice(0, 31));
  ws.addRow([title]).font = { bold: true, size: 13 };
  ws.addRow([]);
  const h = ws.addRow(head);
  h.font = { bold: true };
  h.eachCell((c) => {
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
  });
  for (const r of rows) ws.addRow(r);
  ws.columns.forEach((c, i) => {
    c.width = i === 0 ? 24 : 15;
    if (moneyCols.includes(i)) c.numFmt = MONEY;
  });
  return ws;
}

export async function reportXlsx(ctx: AppContext, actor: Actor, from: string, to: string, lang: Lang): Promise<Buffer> {
  const r = report(ctx, actor, from, to);
  const tr = (s: string) => translate(lang, s);
  const shop = getShop(ctx).name;
  const range = `${shop} · ${from} → ${to}`;
  const wb = new ExcelJS.Workbook();
  sheet(
    wb,
    tr('Tổng quan'),
    `${tr('Báo cáo')} ${range}`,
    [tr('Chỉ tiêu'), tr('Giá trị')],
    [
      [tr('Phiếu nhận'), r.received],
      [tr('Phiếu đã nghiệm thu'), r.done],
      [tr('Không sửa'), r.notRepaired],
      [tr('Phiếu đã hủy'), r.cancelled],
      [tr('Doanh thu'), r.revenue],
      [tr('Tiền công'), r.laborRevenue],
      [tr('Tiền vật tư'), r.partsRevenue],
      [tr('Phí khảo sát'), r.inspectionFees],
      [tr('Giảm giá'), r.discount],
      [tr('Giá vốn vật tư'), r.partsCost],
      [tr('Hoàn tiền'), r.refunds],
      [tr('Lãi gộp'), r.grossProfit],
      [tr('Tiền giờ công'), r.laborCost],
      ...PAY_METHODS.map((m) => [tr(PAY_METHOD_LABELS[m]), r.byMethod[m]] as [string, number]),
      [tr('Thu khác'), r.cashIn],
      [tr('Chi'), r.cashOut],
      [tr('Lãi lỗ'), r.profit],
      [tr('Hoa hồng thợ'), r.commission],
      [tr('KTV đang giữ tiền thu hộ'), r.codHeld],
      [tr('Phản hồi trung bình (phút)'), r.avgResponseMin ?? ''],
      [tr('Đúng hẹn (%)'), r.onTimeRate ?? ''],
      [tr('Sửa lần đầu (%)'), r.firstTimeFixRate ?? ''],
      [tr('Phiếu bảo hành'), r.warrantyJobs],
      [tr('Khách mới'), r.newCustomers],
    ],
    [1],
  );
  sheet(wb, tr('Theo ngày'), range, [tr('Ngày'), tr('Phiếu nhận'), tr('Phiếu đã nghiệm thu'), tr('Doanh thu')], r.byDay.map((d) => [d.day, d.received, d.done, d.revenue]), [3]);
  sheet(
    wb,
    tr('Theo KTV'),
    range,
    [tr('Kỹ thuật viên'), tr('Phiếu đã nghiệm thu'), tr('Lượt đến'), tr('Giờ công'), tr('Tiền công'), tr('Hoa hồng')],
    r.byTech.map((s) => [s.name, s.jobs, s.visits, Math.round(s.laborMinutes / 6) / 10, s.laborRevenue, s.commission]),
    [4, 5],
  );
  sheet(
    wb,
    tr('Lãi từng phiếu'),
    range,
    [tr('Mã phiếu'), tr('Khách'), tr('Thiết bị'), tr('Doanh thu'), tr('Giá vốn vật tư'), tr('Công thợ'), tr('Lãi')],
    r.jobProfit.map((j) => [j.code, j.customerName, j.device, j.revenue, j.partsCost, j.labor, j.profit]),
    [3, 4, 5, 6],
  );
  sheet(wb, tr('Phản hồi'), range, [tr('Mức ưu tiên'), tr('Phiếu'), tr('Phản hồi trung bình (phút)')], r.responseByPriority.map((p) => [tr(PRIORITY_LABELS[p.priority]), p.jobs, p.avgMin]), []);
  sheet(wb, tr('Vật tư'), range, [tr('Vật tư'), tr('Số lượng'), tr('Doanh thu'), tr('Giá vốn')], r.topParts.map((s) => [s.name, s.qty, s.amount, s.cost]), [2, 3]);
  sheet(wb, tr('Công việc'), range, [tr('Công việc'), tr('Số lượng'), tr('Doanh thu')], r.topLabor.map((s) => [s.name, s.qty, s.amount]), [2]);
  sheet(wb, tr('Lỗi lặp'), range, [tr('Thiết bị'), tr('Phiếu bảo hành'), tr('Phiếu đã nghiệm thu')], r.repeatByDevice.map((s) => [s.device, s.warranty, s.jobs]), []);
  sheet(wb, tr('Tồn thấp'), range, [tr('Vật tư'), tr('Tồn'), tr('Tồn tối thiểu')], r.lowStock.map((s) => [s.name, s.stock, s.minStock]), []);
  sheet(wb, tr('Thu chi'), range, [tr('Nhóm'), tr('Loại'), tr('Số tiền')], r.cash.map((c) => [c.category, tr(c.kind === 'in' ? 'Thu' : 'Chi'), c.amount]), [2]);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

/** Danh sách phiếu theo bộ lọc (xuất Excel). */
export async function jobsXlsx(ctx: AppContext, actor: Actor, list: JobListItemDto[], lang: Lang): Promise<Buffer> {
  requirePerm(actor, 'job.view');
  const tr = (s: string) => translate(lang, s);
  const wb = new ExcelJS.Workbook();
  sheet(
    wb,
    tr('Phiếu việc'),
    `${tr('Phiếu việc')} ${getShop(ctx).name}`,
    [
      tr('Mã phiếu'),
      tr('Ngày nhận'),
      tr('Khách'),
      tr('Số điện thoại'),
      tr('Địa chỉ'),
      tr('Khu vực'),
      tr('Loại việc'),
      tr('Thiết bị'),
      tr('Lỗi'),
      tr('Ưu tiên'),
      tr('KTV chính'),
      tr('Trạng thái'),
      tr('Lịch hẹn'),
      tr('Phải trả'),
      tr('Đã trả'),
    ],
    list.map((j) => [
      j.code,
      shopDay(ctx, j.createdAt),
      j.customerName,
      j.customerPhone,
      j.address,
      j.areaName,
      j.skillName,
      `${j.device} ${j.brand}`.trim(),
      j.issue,
      tr(PRIORITY_LABELS[j.priority]),
      j.techName,
      tr(JOB_STATUS_LABELS[j.status]),
      j.nextVisitAt ? shopDateTime(ctx, j.nextVisitAt) : '',
      j.due,
      j.paid,
    ]),
    [13, 14],
  );
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export async function payrollXlsx(ctx: AppContext, actor: Actor, from: string, to: string, lang: Lang): Promise<Buffer> {
  const p = payroll(ctx, actor, from, to);
  const tr = (s: string) => translate(lang, s);
  const wb = new ExcelJS.Workbook();
  const head = [tr('Nhân viên'), tr('Phiếu đã nghiệm thu'), tr('Tiền công'), tr('Hoa hồng'), tr('Giờ công'), tr('Tiền giờ công'), tr('Thưởng'), tr('Lương cứng'), tr('Phạt'), tr('Tạm ứng'), tr('Còn nhận')];
  const line = (n: string, r: Omit<(typeof p.rows)[number], 'staffId' | 'name'>) => [
    n,
    r.jobs,
    r.revenue,
    r.commission,
    Math.round(r.laborMinutes / 6) / 10,
    r.hourlyPay,
    r.bonus,
    r.salary,
    r.penalty,
    r.advance,
    r.net,
  ];
  const ws = sheet(wb, tr('Tiền công'), `${tr('Bảng tiền công')} ${getShop(ctx).name} · ${from} → ${to}`, head, [...p.rows.map((r) => line(r.name, r)), line(tr('Tổng'), p.total)], [2, 3, 5, 6, 7, 8, 9, 10]);
  ws.lastRow!.font = { bold: true };
  sheet(
    wb,
    tr('Khoản điều chỉnh'),
    `${from} → ${to}`,
    [tr('Ngày'), tr('Nhân viên'), tr('Loại'), tr('Số tiền'), tr('Ghi chú')],
    p.items.map((i) => [i.day, i.staffName, tr({ bonus: 'Thưởng', penalty: 'Phạt', advance: 'Tạm ứng', salary: 'Lương cứng' }[i.kind]), i.amount, i.note]),
    [3],
  );
  return Buffer.from(await wb.xlsx.writeBuffer());
}
