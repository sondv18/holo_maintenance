// SPDX-License-Identifier: GPL-3.0-or-later
// ĐIỀU PHỐI: lượt đến nhà khách (lịch hẹn), phân kỹ thuật viên chống trùng lịch, check-in/out, giờ công;
// lịch bảo dưỡng định kỳ; tiền KTV thu hộ (COD). docs/02-dac-ta.md mục 4b.
// Phần này cố ý tách riêng, gọn, để HOLO Cleaning / Moving dùng lại làm khuôn điều phối đội.
// Thời gian là mili-giây UTC; hiển thị theo giờ máy.
import { z } from 'zod';
import type { JobListItemDto, JobStatus, PayMethod, Priority } from './service.ts';

const str = (max: number) => z.string().trim().max(max);
const id = z.string().min(1).max(64);
const clientKey = z.string().min(8).max(64);
const time = z.number().int().min(0);
const money = z.number().int().min(0).max(1_000_000_000);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày không hợp lệ');

export const MINUTE_MS = 60_000;
/** Một lượt đến dài tối đa 12 giờ (BR-31). */
export const MAX_VISIT_MS = 12 * 3_600_000;

// ---------- lượt đến (lịch hẹn)
export const VISIT_KINDS = ['survey', 'work', 'revisit', 'warranty', 'maintenance'] as const;
export type VisitKind = (typeof VISIT_KINDS)[number];
export const VISIT_KIND_LABELS: Record<VisitKind, string> = {
  survey: 'Khảo sát',
  work: 'Sửa chữa, thi công',
  revisit: 'Hẹn lại',
  warranty: 'Bảo hành',
  maintenance: 'Bảo dưỡng',
};
export const VISIT_STATUSES = ['planned', 'in_progress', 'done', 'cancelled'] as const;
export type VisitStatus = (typeof VISIT_STATUSES)[number];
export const VISIT_STATUS_LABELS: Record<VisitStatus, string> = { planned: 'Đã hẹn', in_progress: 'Đang làm', done: 'Xong', cancelled: 'Đã hủy' };
/** Lượt còn chiếm lịch của KTV (dùng để chống trùng). */
export const BUSY_VISIT: VisitStatus[] = ['planned', 'in_progress'];

const team = {
  /** Đội đi (1–10 KTV); người đầu tiên là trưởng nhóm nếu không chỉ định. */
  staffIds: z.array(id).min(1, 'Chọn kỹ thuật viên').max(10),
  leadStaffId: z
    .string()
    .max(64)
    .nullish()
    .transform((v) => v || null),
};
export const VisitInput = z.object({
  clientKey,
  kind: z.enum(VISIT_KINDS).default('survey'),
  startAt: time,
  endAt: time,
  ...team,
  note: str(500).default(''),
});
/** Đổi giờ / đổi đội của lượt chưa bắt đầu: bắt buộc lý do (BR-32). */
export const VisitUpdateInput = z.object({
  startAt: time,
  endAt: time,
  ...team,
  note: str(500).default(''),
  reason: str(300).min(1, 'Nhập lý do đổi lịch'),
});
export const VisitCancelInput = z.object({ reason: str(300).min(1, 'Nhập lý do hủy lịch') });
export const CheckInInput = z.object({ note: str(300).default('') });
export const CheckOutInput = z.object({ resultNote: str(1000).default('') });
/** Sửa giờ công của một KTV trên lượt đã xong: cần quyền điều phối và lý do (BR-34). */
export const LaborEditInput = z.object({ staffId: id, minutes: z.number().int().min(0).max(24 * 60), reason: str(300).min(1, 'Nhập lý do sửa giờ công') });

export interface VisitStaffDto {
  staffId: string;
  name: string;
  lead: boolean;
  /** Phút công đã ghi (khi check-out), đơn giá giờ và tiền giờ công đã chốt. */
  minutes: number;
  rate: number;
  pay: number;
}
export interface VisitDto {
  id: string;
  jobId: string;
  jobCode: string;
  jobStatus: JobStatus;
  kind: VisitKind;
  status: VisitStatus;
  startAt: number;
  endAt: number;
  checkinAt: number | null;
  checkoutAt: number | null;
  note: string;
  resultNote: string;
  cancelReason: string | null;
  customerName: string;
  customerPhone: string;
  address: string;
  areaName: string;
  skillName: string;
  device: string;
  priority: Priority;
  /** Đã qua giờ hẹn mà chưa check-in. */
  late: boolean;
  staff: VisitStaffDto[];
}
export interface VisitResultDto {
  visit: VisitDto;
  /** Cảnh báo không chặn: KTV không có kỹ năng / không phụ trách khu vực này. */
  warnings: string[];
}

// ---------- lịch điều phối
export const ScheduleQuery = z.object({ from: day, to: day, staff: z.string().max(64).optional() }).refine((q) => q.from <= q.to, { message: 'Ngày bắt đầu phải trước ngày kết thúc' });
export interface ScheduleDto {
  from: string;
  to: string;
  staff: { id: string; name: string; skillIds: string[]; areaIds: string[] }[];
  visits: VisitDto[];
  /** Phiếu mở chưa có lịch hẹn nào đang chờ (cần điều phối). */
  unscheduled: JobListItemDto[];
}
export const SuggestQuery = z.object({
  jobId: id,
  startAt: z.coerce.number().int().min(0),
  endAt: z.coerce.number().int().min(0),
  /** Bỏ qua chính lượt đang đổi giờ khi xét trùng. */
  excludeVisitId: z.string().max(64).optional(),
});
export interface TechSuggestionDto {
  staffId: string;
  name: string;
  skillMatch: boolean;
  areaMatch: boolean;
  free: boolean;
  /** Lượt đang chiếm lịch gây trùng (nếu có). */
  conflict: { jobCode: string; startAt: number; endAt: number } | null;
  visitsThatDay: number;
  minutesThatDay: number;
}

/** Hai khoảng giờ chạm nhau khi tính cả thời gian di chuyển giữa hai nhà khách (BR-31). */
export function overlaps(aStart: number, aEnd: number, bStart: number, bEnd: number, bufferMs = 0): boolean {
  return aStart < bEnd + bufferMs && bStart < aEnd + bufferMs;
}
/** Phút công của một lượt: từ check-in tới check-out, làm tròn phút (BR-34). */
export function laborMinutes(checkinAt: number, checkoutAt: number): number {
  return Math.max(0, Math.round((checkoutAt - checkinAt) / MINUTE_MS));
}
/** Tiền giờ công = phút × đơn giá giờ / 60, làm tròn đồng (TC-07). */
export function laborPay(minutes: number, hourlyRate: number): number {
  return Math.round((minutes * hourlyRate) / 60);
}
/** Thứ tự gợi ý KTV: rảnh trước, đúng kỹ năng, đúng khu vực, ít việc trong ngày (BR-30). */
export function rankSuggestions(list: TechSuggestionDto[]): TechSuggestionDto[] {
  const score = (s: TechSuggestionDto) => (s.free ? 1000 : 0) + (s.skillMatch ? 100 : 0) + (s.areaMatch ? 10 : 0);
  return [...list].sort((a, b) => score(b) - score(a) || a.minutesThatDay - b.minutesThatDay || a.visitsThatDay - b.visitsThatDay || a.name.localeCompare(b.name));
}

// ---------- bảo dưỡng định kỳ (BR-35)
export const PlanInput = z.object({
  customerId: z
    .string()
    .max(64)
    .nullish()
    .transform((v) => v || null),
  customerName: str(80).default(''),
  customerPhone: str(20)
    .default('')
    .transform((v) => v.replace(/[^\d+]/g, '')),
  address: str(300).min(1, 'Nhập địa chỉ làm việc'),
  areaId: z
    .string()
    .max(64)
    .nullish()
    .transform((v) => v || null),
  skillId: z
    .string()
    .max(64)
    .nullish()
    .transform((v) => v || null),
  device: str(160).min(1, 'Nhập thiết bị hoặc hạng mục'),
  brand: str(60).default(''),
  /** Chu kỳ bảo dưỡng, tháng. */
  intervalMonths: z.number().int().min(1).max(60),
  /** Kỳ bảo dưỡng kế tiếp. */
  nextDue: day,
  /** Công việc mặc định đưa vào báo giá (không bắt buộc). */
  serviceId: z
    .string()
    .max(64)
    .nullish()
    .transform((v) => v || null),
  note: str(500).default(''),
  active: z.boolean().default(true),
});
export const PlanFromJobInput = z.object({ jobId: id, intervalMonths: z.number().int().min(1).max(60) });
export const PlanQuery = z.object({ dueWithin: z.coerce.number().int().min(0).max(366).optional(), q: str(80).default('') });
export const PlanCreateJobInput = z.object({ clientKey, due: day });
export interface PlanDto {
  id: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  address: string;
  areaId: string | null;
  areaName: string;
  skillId: string | null;
  skillName: string;
  device: string;
  brand: string;
  intervalMonths: number;
  nextDue: string;
  serviceId: string | null;
  note: string;
  active: boolean;
  /** Đến hạn hoặc quá hạn (theo ngày của cơ sở). */
  due: boolean;
  /** Phiếu bảo dưỡng đang mở của kế hoạch (nếu có) và phiếu gần nhất. */
  openJob: { id: string; code: string; status: JobStatus } | null;
  lastJob: { id: string; code: string; doneAt: number | null } | null;
}

/** Cộng tháng cho ngày yyyy-mm-dd; ngày cuối tháng giữ cuối tháng (31/01 + 1 tháng = 28/02 hoặc 29/02). */
export function addMonths(d: string, n: number): string {
  const [y, m, dd] = d.split('-').map(Number) as [number, number, number];
  const total = y * 12 + (m - 1) + n;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  const last = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  return `${ny}-${String(nm).padStart(2, '0')}-${String(Math.min(dd, last)).padStart(2, '0')}`;
}

// ---------- tiền KTV thu hộ (COD) (BR-33)
/** Nộp toàn bộ tiền mặt KTV đang giữ; `amount` là số người dùng đang thấy, lệch thì báo tải lại. */
export const RemitInput = z.object({ clientKey, staffId: id, amount: money.min(1, 'Không có tiền cần nộp'), note: str(300).default('') });
export interface CodDto {
  staff: { staffId: string; name: string; amount: number; count: number; oldestAt: number }[];
  payments: { id: string; jobId: string; jobCode: string; staffId: string; method: PayMethod; amount: number; at: number }[];
  remits: { id: string; staffId: string; name: string; amount: number; day: string; by: string | null; at: number; note: string }[];
}
