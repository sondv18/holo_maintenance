// SPDX-License-Identifier: GPL-3.0-or-later
// Khách hàng, thu chi, tiền công, báo cáo (docs/02-dac-ta.md mục 6–8). Tiền là số nguyên đồng.
import { z } from 'zod';
import { COMMISSION_KINDS, type CommissionKind, type JobStatus, type PayMethod, type Priority, PAY_METHODS } from './service.ts';

const str = (max: number) => z.string().trim().max(max);
const money = z.number().int().min(0).max(1_000_000_000);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày không hợp lệ');

// ---------- khách hàng
export const CustomerInput = z.object({
  name: str(80).default(''),
  phone: str(20)
    .default('')
    .transform((v) => v.replace(/[^\d+]/g, '')),
  address: str(300).default(''),
  note: str(500).default(''),
});
export interface CustomerDto {
  id: string;
  name: string;
  phone: string;
  address: string;
  note: string;
  /** Số phiếu (không tính phiếu hủy) và tổng tiền các phiếu đã nghiệm thu. */
  visits: number;
  spent: number;
  lastVisitAt: number | null;
  createdAt: number;
}

// ---------- hoa hồng riêng theo thợ (TC-01)
export const StaffRatesInput = z.object({
  rates: z.array(z.object({ serviceId: z.string().min(1).max(64), kind: z.enum(COMMISSION_KINDS), value: money })).max(500),
});
export interface StaffRateDto {
  serviceId: string;
  kind: CommissionKind;
  value: number;
}

// ---------- thu chi
export const CASH_KINDS = ['in', 'out'] as const;
export type CashKind = (typeof CASH_KINDS)[number];
/** Nhóm gợi ý; người dùng gõ nhóm khác được. */
export const CASH_CATEGORIES: Record<CashKind, string[]> = {
  in: ['Bán vật tư lẻ', 'Thu khác'],
  out: ['Xăng xe, gửi xe', 'Mặt bằng', 'Dụng cụ', 'Lương', 'Tạm ứng', 'Nộp ngân hàng', 'Chi khác'],
};
export const CashEntryInput = z.object({
  kind: z.enum(CASH_KINDS),
  category: str(60).min(1, 'Chọn nhóm thu chi'),
  amount: money.min(1, 'Nhập số tiền'),
  method: z.enum(PAY_METHODS).default('cash'),
  note: str(300).default(''),
  day: day.optional(),
});
export interface CashEntryDto {
  id: string;
  day: string;
  kind: CashKind;
  category: string;
  amount: number;
  method: PayMethod;
  note: string;
  createdBy: string | null;
  createdAt: number;
}
export const CashCountInput = z.object({ day, counted: money, note: str(300).default('') });
export interface CashBookDto {
  day: string;
  /** Tồn đầu ngày = số kiểm két gần nhất trước ngày này (0 nếu chưa kiểm lần nào). */
  opening: number;
  openingFrom: string | null;
  /** Tiền mặt của phiếu vào quỹ trong ngày: thu tại quầy, cộng tiền KTV thu hộ đã nộp, trừ tiền mặt hoàn lại. */
  ticketCash: number;
  /** Trong đó: tiền KTV thu hộ nộp lại trong ngày (BR-33). */
  codRemitted: number;
  cashIn: number;
  cashOut: number;
  expected: number;
  count: { counted: number; expected: number; diff: number; note: string; by: string | null; at: number } | null;
  entries: CashEntryDto[];
  /** Ngoài tiền mặt: chuyển khoản, thẻ của phiếu trong ngày (để đối chiếu sao kê). */
  ticketTransfer: number;
  ticketCard: number;
}

// ---------- tiền công
export const PAYROLL_KINDS = ['bonus', 'penalty', 'advance', 'salary'] as const;
export type PayrollKind = (typeof PAYROLL_KINDS)[number];
export const PAYROLL_KIND_LABELS: Record<PayrollKind, string> = { bonus: 'Thưởng', penalty: 'Phạt', advance: 'Tạm ứng', salary: 'Lương cứng' };
/** Lương cứng mỗi tháng của thợ, áp dụng từ ngày `from`. Bảng tiền công chia theo số ngày của kỳ trong tháng. */
export const StaffSalaryInput = z.object({ amount: money, from: day });
export interface StaffSalaryDto {
  /** Mức đang áp dụng hôm nay (0 = không có lương cứng). */
  amount: number;
  history: { from: string; amount: number; by: string | null }[];
}

export const PayrollItemInput = z.object({
  staffId: z.string().min(1).max(64),
  day,
  kind: z.enum(PAYROLL_KINDS),
  amount: money.min(1, 'Nhập số tiền'),
  note: str(300).default(''),
});
export interface PayrollItemDto {
  id: string;
  staffId: string;
  staffName: string;
  day: string;
  kind: PayrollKind;
  amount: number;
  note: string;
  createdBy: string | null;
  createdAt: number;
}
export interface PayrollRowDto {
  staffId: string;
  name: string;
  /** Số phiếu đã nghiệm thu mà nhân viên là KTV chính. */
  jobs: number;
  /** Tiền công thợ làm (dòng công), sau giảm giá. */
  revenue: number;
  commission: number;
  /** Phút công trên các lượt đến đã check-out trong kỳ và tiền giờ công (TC-07). */
  laborMinutes: number;
  hourlyPay: number;
  bonus: number;
  penalty: number;
  advance: number;
  salary: number;
  /** Còn nhận = hoa hồng + tiền giờ công + thưởng + lương cứng − phạt − tạm ứng. */
  net: number;
}
export interface PayrollDto {
  from: string;
  to: string;
  rows: PayrollRowDto[];
  total: Omit<PayrollRowDto, 'staffId' | 'name'>;
  items: PayrollItemDto[];
  /** Kỳ đã chốt giao với khoảng đang xem. */
  closed: PayrollPeriodDto[];
}
export const PeriodInput = z.object({ from: day, to: day }).refine((p) => p.from <= p.to, { message: 'Ngày bắt đầu phải trước ngày kết thúc' });
export const ReopenInput = z.object({ reason: str(300).min(1, 'Nhập lý do mở chốt') });
export interface PayrollPeriodDto {
  id: string;
  from: string;
  to: string;
  status: 'closed' | 'reopened';
  closedBy: string | null;
  closedAt: number;
  reopenedBy: string | null;
  reopenedAt: number | null;
  reopenReason: string | null;
}

export function payrollNet(r: Pick<PayrollRowDto, 'commission' | 'hourlyPay' | 'bonus' | 'salary' | 'penalty' | 'advance'>): number {
  return r.commission + r.hourlyPay + r.bonus + r.salary - r.penalty - r.advance;
}

// ---------- báo cáo (BR-25, BR-36)
export interface ReportDto {
  from: string;
  to: string;
  /** Phiếu nhận trong kỳ, phiếu nghiệm thu trong kỳ, phiếu hủy trong kỳ. */
  received: number;
  done: number;
  cancelled: number;
  notRepaired: number;
  /** Doanh thu = tiền phải trả của phiếu nghiệm thu trong kỳ (sau giảm giá). */
  revenue: number;
  laborRevenue: number;
  partsRevenue: number;
  inspectionFees: number;
  discount: number;
  /** Giá vốn vật tư đã dùng cho phiếu nghiệm thu trong kỳ. */
  partsCost: number;
  /** Tiền giờ công các lượt check-out trong kỳ (TC-07). */
  laborCost: number;
  grossProfit: number;
  refunds: number;
  byMethod: Record<PayMethod, number>;
  byDay: { day: string; received: number; done: number; revenue: number }[];
  byTech: { staffId: string; name: string; jobs: number; laborRevenue: number; commission: number; laborMinutes: number; visits: number }[];
  /** Thời gian phản hồi trung bình (phút): từ nhận yêu cầu tới lần check-in đầu tiên, theo mức ưu tiên (BR-36). */
  avgResponseMin: number | null;
  responseByPriority: { priority: Priority; jobs: number; avgMin: number }[];
  /** Tỷ lệ đúng hẹn: lượt check-in không trễ quá 15 phút so với giờ hẹn. */
  onTimeRate: number | null;
  /** Tỷ lệ sửa lần đầu: phiếu nghiệm thu đã sửa chỉ cần một lượt đến và chưa phát sinh phiếu bảo hành. */
  firstTimeFixRate: number | null;
  /** Lỗi lặp: phiếu bảo hành mở trong kỳ, theo thiết bị. */
  warrantyJobs: number;
  repeatByDevice: { device: string; jobs: number; warranty: number }[];
  bySkill: { name: string; jobs: number; revenue: number }[];
  byArea: { name: string; jobs: number; revenue: number }[];
  topParts: { name: string; qty: number; amount: number; cost: number }[];
  topLabor: { name: string; qty: number; amount: number }[];
  lowStock: { id: string; name: string; stock: number; minStock: number }[];
  wip: Record<JobStatus, number>;
  /** Tiền KTV đang giữ chưa nộp (BR-33). */
  codHeld: number;
  cash: { kind: CashKind; category: string; amount: number }[];
  cashIn: number;
  cashOut: number;
  commission: number;
  /** Lãi lỗ đơn giản = lãi gộp − tiền giờ công + thu khác − chi. */
  profit: number;
  newCustomers: number;
  /** Lãi từng phiếu nghiệm thu trong kỳ: doanh thu − giá vốn vật tư − hoa hồng − tiền giờ công. */
  jobProfit: { id: string; code: string; customerName: string; device: string; revenue: number; partsCost: number; labor: number; profit: number }[];
}
