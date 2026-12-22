// SPDX-License-Identifier: GPL-3.0-or-later
// Vai trò và quyền của đơn vị giao hàng (docs/02-dac-ta.md mục 9).

export type SystemRole = 'owner' | 'manager' | 'dispatcher' | 'driver' | 'hub';
export const SYSTEM_ROLES: SystemRole[] = ['owner', 'manager', 'dispatcher', 'driver', 'hub'];

export const ROLE_LABELS: Record<SystemRole, string> = {
  owner: 'Chủ cơ sở',
  manager: 'Quản lý',
  dispatcher: 'Tiếp nhận, điều phối',
  driver: 'Tài xế giao hàng',
  hub: 'Nhân viên kho, phân loại',
};

export type Permission =
  | 'order.view' // xem đơn, theo dõi kiện, chuyến
  | 'order.create' // nhận đơn, sửa thông tin đơn, ghi khiếu nại
  | 'order.price' // phụ phí, giảm phí, sửa COD khi đang giao, quyết định bồi thường
  | 'order.cancel' // hủy đơn
  | 'hub.scan' // quét nhận vào kho, phân tuyến, nhận hàng về kho, trả hàng hoàn cho người gửi
  | 'dispatch.manage' // xếp chuyến, thêm / bỏ đơn, đổi giờ, hủy chuyến, chuyển tài xế, sửa giờ công
  | 'trip.work' // quét lên xe, xuất phát, giao, báo thất bại, kết thúc chuyến, chi phí chuyến (chuyến của mình)
  | 'cod.remit' // đối soát tài xế: nhận tiền thu hộ, hoàn chi phí đã ứng
  | 'payout.manage' // đối soát người gửi, chuyển trả tiền thu hộ
  | 'cash.manage' // thu chi, kiểm két, thu phí tại quầy
  | 'payroll.view_all'
  | 'payroll.manage'
  | 'payroll.close'
  | 'report.view'
  | 'customer.manage'
  | 'catalog.manage' // tuyến và bảng phí, xe, nhân viên
  | 'settings.manage'
  | 'users.manage';

const MATRIX: Record<SystemRole, Permission[]> = {
  owner: [
    'order.view',
    'order.create',
    'order.price',
    'order.cancel',
    'hub.scan',
    'dispatch.manage',
    'trip.work',
    'cod.remit',
    'payout.manage',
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
    'order.view',
    'order.create',
    'order.price',
    'order.cancel',
    'hub.scan',
    'dispatch.manage',
    'trip.work',
    'cod.remit',
    'payout.manage',
    'cash.manage',
    'payroll.view_all',
    'payroll.manage',
    'report.view',
    'customer.manage',
  ],
  dispatcher: ['order.view', 'order.create', 'hub.scan', 'dispatch.manage', 'trip.work', 'cod.remit', 'customer.manage'],
  driver: ['order.view', 'trip.work'],
  hub: ['order.view', 'order.create', 'hub.scan'],
};

export function roleCan(role: SystemRole, p: Permission): boolean {
  return MATRIX[role]?.includes(p) ?? false;
}

export function permissionsOf(role: SystemRole): Permission[] {
  return [...(MATRIX[role] ?? [])];
}

export const isOwner = (r: SystemRole) => r === 'owner';
