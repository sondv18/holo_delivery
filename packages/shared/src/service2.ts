// SPDX-License-Identifier: GPL-3.0-or-later
// Người gửi (khách hàng), thu chi, tiền công, báo cáo (docs/02-dac-ta.md mục 2.8–2.9). Tiền là số nguyên đồng.
import { z } from 'zod';
import { PAY_METHODS, type PayMethod } from './catalog.ts';
import type { SenderBank } from './bank.ts';
import type { ClaimState, FailReason, OrderStatus } from './orders.ts';

const str = (max: number) => z.string().trim().max(max);
const money = z.number().int().min(0).max(1_000_000_000);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày không hợp lệ');

// ---------- người gửi (khách hàng)
export const CustomerInput = z.object({
  name: str(80).default(''),
  phone: str(20)
    .default('')
    .transform((v) => v.replace(/[^\d+]/g, '')),
  address: str(300).default(''),
  /** Tài khoản nhận tiền thu hộ khi đối soát (BR-35). bankBin: mã BIN 6 số để sinh VietQR (bỏ trống: nhận ra theo tên ngân hàng). */
  bankBin: z
    .string()
    .trim()
    .regex(/^(\d{6})?$/, 'Mã BIN ngân hàng gồm 6 chữ số')
    .default(''),
  bankName: str(60).default(''),
  bankAccountNo: str(30).default(''),
  bankAccountName: str(80).default(''),
  note: str(500).default(''),
});
export interface CustomerDto {
  id: string;
  name: string;
  phone: string;
  address: string;
  bankBin: string;
  bankName: string;
  bankAccountNo: string;
  bankAccountName: string;
  /** Tài khoản đã tách trường (đọc được cả dữ liệu cũ một chuỗi); null khi chưa khai. */
  bank: SenderBank | null;
  note: string;
  /** Số đơn đã gửi (không tính đơn hủy), số đơn giao thành công, số đơn hoàn. */
  orders: number;
  delivered: number;
  returned: number;
  /** Tiền đang chờ đối soát (đơn đã khép chưa chuyển trả) và tổng đã chuyển trả. */
  unsettled: number;
  paidOut: number;
  lastOrderAt: number | null;
  createdAt: number;
}

// ---------- thu chi
export const CASH_KINDS = ['in', 'out'] as const;
export type CashKind = (typeof CASH_KINDS)[number];
/** Nhóm gợi ý; người dùng gõ nhóm khác được. */
export const CASH_CATEGORIES: Record<CashKind, string[]> = {
  in: ['Thu phí giao hàng', 'Người gửi nộp phí', 'Thu khác'],
  out: ['Chuyển trả người gửi', 'Bồi thường', 'Nhiên liệu', 'Phí đường, cầu', 'Gửi xe, bến bãi', 'Sửa chữa xe', 'Mặt bằng', 'Bao bì, tem nhãn', 'Lương', 'Tạm ứng', 'Nộp ngân hàng', 'Chi khác'],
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
  /** Tiền mặt của đơn vào quỹ trong ngày: phí thu tại quầy, cộng thực nộp đối soát tài xế, trừ tiền mặt hoàn lại. */
  ticketCash: number;
  /** Trong đó: thực nộp đối soát tài xế trong ngày = tiền thu hộ − chi phí chuyến tài xế đã ứng (có thể âm) (BR-33, BR-41). */
  codRemitted: number;
  cashIn: number;
  cashOut: number;
  expected: number;
  count: { counted: number; expected: number; diff: number; note: string; by: string | null; at: number } | null;
  entries: CashEntryDto[];
  /** Ngoài tiền mặt: chuyển khoản, thẻ của đơn trong ngày (để đối chiếu sao kê). */
  ticketTransfer: number;
  ticketCard: number;
}

// ---------- tiền công
export const PAYROLL_KINDS = ['bonus', 'penalty', 'advance', 'salary'] as const;
export type PayrollKind = (typeof PAYROLL_KINDS)[number];
export const PAYROLL_KIND_LABELS: Record<PayrollKind, string> = { bonus: 'Thưởng', penalty: 'Phạt', advance: 'Tạm ứng', salary: 'Lương cứng' };
/** Lương cứng mỗi tháng của nhân viên, áp dụng từ ngày `from`. Bảng tiền công chia theo số ngày của kỳ trong tháng. */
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
  /** Số chuyến đã về và số đơn giao thành công trong kỳ (theo ngày giao). */
  trips: number;
  drops: number;
  /** Tiền theo đơn giao thành công = số đơn × đơn giá mỗi đơn đã chốt lúc giao (TC-02). */
  dropPay: number;
  /** Phút công trên các chuyến đã về trong kỳ và tiền giờ công (TC-07). */
  laborMinutes: number;
  hourlyPay: number;
  bonus: number;
  penalty: number;
  advance: number;
  salary: number;
  /** Còn nhận = tiền theo đơn + tiền giờ công + thưởng + lương cứng − phạt − tạm ứng. */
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

export function payrollNet(r: Pick<PayrollRowDto, 'dropPay' | 'hourlyPay' | 'bonus' | 'salary' | 'penalty' | 'advance'>): number {
  return r.dropPay + r.hourlyPay + r.bonus + r.salary - r.penalty - r.advance;
}

// ---------- báo cáo (BR-25, BR-36)
export interface ReportDto {
  from: string;
  to: string;
  /** Đơn nhận trong kỳ; đơn khép trong kỳ: giao thành công, đã hoàn, thất lạc; đơn hủy. */
  received: number;
  delivered: number;
  returned: number;
  lost: number;
  cancelled: number;
  /** Tỷ lệ giao thành công = giao thành công / (giao thành công + hoàn + thất lạc) của đơn khép trong kỳ (BR-36). */
  successRate: number | null;
  /** Giao thành công ngay lần đầu / giao thành công. */
  firstAttemptRate: number | null;
  /** Số lần giao thất bại trong kỳ theo lý do. */
  failedAttempts: number;
  failReasons: { reason: FailReason; count: number }[];
  /** Thời gian giao trung bình, phút: nhận đơn → giao thành công; vào kho → giao thành công. */
  avgDeliverMin: number | null;
  avgHubToDeliverMin: number | null;
  /** Giao đúng hạn: đơn có hạn (khách yêu cầu hoặc cam kết tuyến) giao xong trước hạn. */
  onTimeRate: number | null;
  /** Doanh thu phí = phí của đơn khép trong kỳ (giao thành công, hoàn, cộng phí hoàn); thất lạc không tính phí. */
  feeRevenue: number;
  returnFees: number;
  discount: number;
  surcharge: number;
  /** Bồi thường chấp nhận trong kỳ và phần đã trừ vào tiền công người chịu trách nhiệm (BR-37). */
  compensation: number;
  deducted: number;
  /** Tiền công theo đơn và giờ công của các chuyến về trong kỳ; chi phí chuyến ghi trong kỳ (BR-41). */
  dropPay: number;
  laborCost: number;
  tripCosts: number;
  /** Lãi gộp = doanh thu phí − tiền công theo đơn − giờ công − chi phí chuyến − bồi thường + phần trừ tiền công. */
  grossProfit: number;
  /** COD: thu được trong kỳ; tài xế đang giữ chưa nộp; đã về quỹ nhưng chưa chuyển trả người gửi; đã chuyển trả trong kỳ. */
  codCollected: number;
  codHeld: number;
  expenseHeld: number;
  codUnsettled: number;
  paidOut: number;
  byMethod: Record<PayMethod, number>;
  byDay: { day: string; received: number; delivered: number; failed: number; fee: number }[];
  /** Lãi tuyến: doanh thu phí của đơn khép theo tuyến − tiền công và chi phí các chuyến của tuyến. */
  byRoute: { routeId: string | null; name: string; orders: number; delivered: number; returned: number; successRate: number | null; fee: number; driverCost: number; tripCosts: number; profit: number }[];
  byDriver: { staffId: string; name: string; trips: number; stops: number; delivered: number; failed: number; successRate: number | null; cod: number; minutes: number }[];
  /** Công suất xe: số chuyến, giờ chạy, % công suất, km, nhiên liệu (thực tế và định mức), phí khác (BR-36, BR-41). */
  byVehicle: { vehicleId: string; name: string; plate: string; trips: number; minutes: number; utilization: number; km: number; fuelCost: number; fuelLiters: number; fuelNormLiters: number; otherCosts: number }[];
  bySender: { customerId: string; name: string; orders: number; delivered: number; returned: number; cod: number; fee: number }[];
  claims: Record<ClaimState, number>;
  wip: Record<OrderStatus, number>;
  cash: { kind: CashKind; category: string; amount: number }[];
  cashIn: number;
  cashOut: number;
  /** Lãi lỗ đơn giản = lãi gộp + thu khác − chi khác (không tính chuyển trả người gửi và chi phí chuyến đã ghi sổ). */
  profit: number;
  newCustomers: number;
}
