// SPDX-License-Identifier: GPL-3.0-or-later
// Vai trò và quyền của dịch vụ sửa chữa, bảo trì tại nhà (docs/02-dac-ta.md mục 9).

export type SystemRole = 'owner' | 'manager' | 'dispatcher' | 'tech' | 'storekeeper';
export const SYSTEM_ROLES: SystemRole[] = ['owner', 'manager', 'dispatcher', 'tech', 'storekeeper'];

export const ROLE_LABELS: Record<SystemRole, string> = {
  owner: 'Chủ cơ sở',
  manager: 'Quản lý',
  dispatcher: 'Tiếp nhận, điều phối',
  tech: 'Kỹ thuật viên',
  storekeeper: 'Thủ kho',
};

export type Permission =
  | 'job.view' // xem phiếu, bảng việc, lịch
  | 'job.create' // nhận yêu cầu, sửa thông tin phiếu
  | 'job.work' // khảo sát, chẩn đoán, báo giá, cập nhật tiến độ
  | 'job.assign' // đổi KTV chính của phiếu
  | 'job.approve' // ghi nhận khách duyệt / từ chối báo giá
  | 'job.accept' // nghiệm thu, thu tiền, cọc
  | 'job.price' // sửa giá khác bảng giá, giảm giá
  | 'job.cancel' // hủy phiếu, hoàn tiền
  | 'dispatch.manage' // hẹn lịch, phân đội, đổi giờ, hủy lịch, sửa giờ công
  | 'visit.work' // check-in / check-out lượt đến của mình
  | 'plan.manage' // lịch bảo dưỡng định kỳ
  | 'cod.remit' // nhận tiền KTV thu hộ nộp lại
  | 'part.issue' // xuất / hoàn vật tư theo phiếu
  | 'stock.manage' // danh mục vật tư, nhập kho, điều chỉnh tồn
  | 'cash.manage' // thu chi, kiểm két
  | 'payroll.view_all'
  | 'payroll.manage'
  | 'payroll.close'
  | 'report.view'
  | 'customer.manage'
  | 'catalog.manage' // bảng giá công, nhân viên, kỹ năng, khu vực
  | 'settings.manage'
  | 'users.manage';

const MATRIX: Record<SystemRole, Permission[]> = {
  owner: [
    'job.view',
    'job.create',
    'job.work',
    'job.assign',
    'job.approve',
    'job.accept',
    'job.price',
    'job.cancel',
    'dispatch.manage',
    'visit.work',
    'plan.manage',
    'cod.remit',
    'part.issue',
    'stock.manage',
    'cash.manage',
    'payroll.view_all',
    'payroll.manage',
    'payroll.close',
    'report.view',
    'customer.manage',
    'catalog.manage',
    'settings.manage',
    'users.manage',
  ],
  manager: [
    'job.view',
    'job.create',
    'job.work',
    'job.assign',
    'job.approve',
    'job.accept',
    'job.price',
    'job.cancel',
    'dispatch.manage',
    'visit.work',
    'plan.manage',
    'cod.remit',
    'part.issue',
    'stock.manage',
    'cash.manage',
    'payroll.view_all',
    'payroll.manage',
    'report.view',
    'customer.manage',
  ],
  dispatcher: ['job.view', 'job.create', 'job.assign', 'job.approve', 'job.accept', 'dispatch.manage', 'visit.work', 'plan.manage', 'cod.remit', 'customer.manage'],
  tech: ['job.view', 'job.work', 'job.approve', 'job.accept', 'visit.work', 'part.issue'],
  storekeeper: ['job.view', 'part.issue', 'stock.manage'],
};

export function roleCan(role: SystemRole, p: Permission): boolean {
  return MATRIX[role]?.includes(p) ?? false;
}

export function permissionsOf(role: SystemRole): Permission[] {
  return [...(MATRIX[role] ?? [])];
}

export const isOwner = (r: SystemRole) => r === 'owner';
