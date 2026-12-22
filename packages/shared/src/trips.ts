// SPDX-License-Identifier: GPL-3.0-or-later
// ĐIỀU PHỐI CHUYẾN GIAO (docs/02-dac-ta.md mục 2.3): chuyến có tuyến, tài xế, xe; chống trùng lịch tài xế và xe
// (tính cả thời gian quay xe); xếp đơn lên chuyến, quét kiện lên xe, xuất phát, giao từng điểm, chuyển tài xế có bàn giao,
// kết thúc chuyến nhận lại kiện; chi phí chuyến; đối soát tài xế (tiền thu hộ − chi phí đã ứng).
// Thời gian là mili-giây UTC; hiển thị theo giờ máy. Trọng lượng là gam.
import { z } from 'zod';
import type { PayMethod } from './catalog.ts';
import type { FeePayer, InspectOption, OrderListItemDto, OrderStatus, TimeSlot } from './orders.ts';

const str = (max: number) => z.string().trim().max(max);
const id = z.string().min(1).max(64);
const clientKey = z.string().min(8).max(64);
const time = z.number().int().min(0);
const money = z.number().int().min(0).max(1_000_000_000);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày không hợp lệ');
const optId = z
  .string()
  .max(64)
  .nullish()
  .transform((v) => v || null);

export const MINUTE_MS = 60_000;
/** Một chuyến dài tối đa 14 giờ (BR-31). */
export const MAX_TRIP_MS = 14 * 3_600_000;

export const TRIP_STATUSES = ['planned', 'in_progress', 'done', 'cancelled'] as const;
export type TripStatus = (typeof TRIP_STATUSES)[number];
export const TRIP_STATUS_LABELS: Record<TripStatus, string> = { planned: 'Đã xếp', in_progress: 'Đang chạy', done: 'Đã về', cancelled: 'Đã hủy' };
/** Chuyến còn chiếm lịch của tài xế và xe (dùng để chống trùng). */
export const BUSY_TRIP: TripStatus[] = ['planned', 'in_progress'];

export const STOP_STATES = ['pending', 'delivered', 'failed', 'handed_over', 'removed'] as const;
export type StopState = (typeof STOP_STATES)[number];
export const STOP_STATE_LABELS: Record<StopState, string> = { pending: 'Chờ giao', delivered: 'Đã giao', failed: 'Thất bại', handed_over: 'Đã bàn giao', removed: 'Bỏ khỏi chuyến' };

// ---------- xếp chuyến (BR-30 → BR-32)
const crew = {
  routeId: optId,
  driverStaffId: id,
  /** Xe (không bắt buộc với tài xế đi xe riêng): có xe thì kiểm trùng lịch xe. */
  vehicleId: optId,
};
export const TripInput = z.object({ clientKey, startAt: time, endAt: time, ...crew, note: str(500).default('') });
export const TripUpdateInput = z.object({ startAt: time, endAt: time, ...crew, note: str(500).default(''), reason: str(300).min(1, 'Nhập lý do đổi chuyến') });
export const TripCancelInput = z.object({ reason: str(300).min(1, 'Nhập lý do hủy chuyến') });
export const StopsAddInput = z.object({ orderIds: z.array(id).min(1).max(300) });
export const StopRemoveInput = z.object({ orderId: id, reason: str(300).min(1, 'Nhập lý do bỏ đơn khỏi chuyến') });
export const LoadScanInput = z.object({ code: str(40).min(1, 'Nhập hoặc quét mã kiện') });
export const StartInput = z.object({ note: str(300).default('') });
export const FinishInput = z.object({
  km: z.number().int().min(0).max(5000).default(0),
  /** Mã các kiện mang về kho (đơn giao thất bại / chưa giao), quét khi về tới kho (BR-16). */
  returnedCodes: z.array(str(40)).max(1000).default([]),
  /** Thiếu kiện so với số phải mang về: bắt buộc lý do, mỗi đơn thiếu thành một khiếu nại thất lạc chờ xử lý. */
  shortageReason: str(300).default(''),
  note: str(1000).default(''),
});
/** Chuyển đơn chưa giao sang chuyến của tài xế khác; người nhận quét đủ mã kiện (BR-17). */
export const HandoverInput = z.object({
  clientKey,
  toTripId: id,
  orderIds: z.array(id).min(1).max(300),
  scannedCodes: z.array(str(40)).min(1, 'Người nhận quét mã kiện').max(1000),
  note: str(300).default(''),
});
/** Sửa giờ công của tài xế trên chuyến đã về: cần quyền điều phối và lý do (BR-34). */
export const LaborEditInput = z.object({ minutes: z.number().int().min(0).max(24 * 60), reason: str(300).min(1, 'Nhập lý do sửa giờ công') });

// ---------- chi phí chuyến (BR-41)
export const TRIP_COST_KINDS = ['fuel', 'toll', 'parking', 'other'] as const;
export type TripCostKind = (typeof TRIP_COST_KINDS)[number];
export const TRIP_COST_LABELS: Record<TripCostKind, string> = { fuel: 'Nhiên liệu', toll: 'Phí đường, cầu', parking: 'Gửi xe, bến bãi', other: 'Chi phí khác' };
export const TripCostInput = z.object({
  clientKey,
  kind: z.enum(TRIP_COST_KINDS),
  amount: money.min(1, 'Nhập số tiền'),
  /** Số lít đổ (chỉ nhiên liệu). */
  liters: z.number().int().min(0).max(2000).default(0),
  /** driver: tài xế ứng tiền mặt, hoàn khi đối soát; company: cơ sở trả thẳng (ghi chi ngay). */
  paidBy: z.enum(['driver', 'company']).default('driver'),
  method: z.enum(['cash', 'transfer', 'card']).default('cash'),
  note: str(300).default(''),
});
export interface TripCostDto {
  id: string;
  tripId: string;
  tripCode: string;
  kind: TripCostKind;
  amount: number;
  liters: number;
  paidBy: 'driver' | 'company';
  staffId: string | null;
  staffName: string;
  note: string;
  settled: boolean;
  by: string | null;
  at: number;
}

export interface StopDto {
  orderId: string;
  orderCode: string;
  orderStatus: OrderStatus;
  seq: number;
  state: StopState;
  receiverName: string;
  receiverPhone: string;
  receiverAddress: string;
  senderName: string;
  inspect: InspectOption;
  callBefore: boolean;
  timeSlot: TimeSlot;
  deliveryNote: string;
  cod: number;
  feePayer: FeePayer;
  collect: number;
  weightG: number;
  attempts: number;
  /** Kiện của đơn: đã quét lên xe chưa. */
  parcels: { id: string; code: string; loaded: boolean; state: string }[];
}
export interface TripDto {
  id: string;
  code: string;
  day: string;
  status: TripStatus;
  routeId: string | null;
  routeName: string;
  driverStaffId: string;
  driverName: string;
  vehicleId: string | null;
  vehicleName: string;
  vehiclePlate: string;
  payloadKg: number;
  startAt: number;
  endAt: number;
  checkinAt: number | null;
  checkoutAt: number | null;
  /** Đã qua giờ xuất phát mà chưa xuất phát. */
  late: boolean;
  km: number;
  minutes: number;
  pay: number;
  note: string;
  resultNote: string;
  cancelReason: string | null;
  stops: StopDto[];
  costs: TripCostDto[];
  /** Tổng trọng lượng các đơn còn trên chuyến, gam. */
  weightG: number;
  /** Tiền mặt tài xế đã thu trên chuyến. */
  cashCollected: number;
  delivered: number;
  failed: number;
}
export interface TripResultDto {
  trip: TripDto;
  /** Cảnh báo không chặn: khác tuyến, vượt tải trọng xe, tài xế không quen tuyến… */
  warnings: string[];
}

// ---------- lịch điều phối
export const TripsQuery = z.object({ from: day, to: day, staff: z.string().max(64).optional() }).refine((q) => q.from <= q.to, { message: 'Ngày bắt đầu phải trước ngày kết thúc' });
export interface TripBoardDto {
  from: string;
  to: string;
  drivers: { id: string; name: string; routeIds: string[] }[];
  vehicles: { id: string; name: string; plate: string; payloadKg: number }[];
  trips: TripDto[];
  /** Đơn ở kho chưa thuộc chuyến nào đang mở, theo tuyến (cần điều phối). */
  waiting: OrderListItemDto[];
}
export const SuggestQuery = z.object({
  startAt: z.coerce.number().int().min(0),
  endAt: z.coerce.number().int().min(0),
  routeId: z.string().max(64).optional(),
  /** Bỏ qua chính chuyến đang đổi giờ khi xét trùng. */
  excludeTripId: z.string().max(64).optional(),
});
export interface DriverSuggestionDto {
  staffId: string;
  name: string;
  routeMatch: boolean;
  free: boolean;
  conflict: { tripCode: string; startAt: number; endAt: number } | null;
  tripsThatDay: number;
  minutesThatDay: number;
}
export interface VehicleSuggestionDto {
  vehicleId: string;
  name: string;
  plate: string;
  payloadKg: number;
  free: boolean;
  conflict: { tripCode: string; startAt: number; endAt: number } | null;
}

/** Hai khoảng giờ chạm nhau khi tính cả thời gian quay xe (BR-31). */
export function overlaps(aStart: number, aEnd: number, bStart: number, bEnd: number, bufferMs = 0): boolean {
  return aStart < bEnd + bufferMs && bStart < aEnd + bufferMs;
}
/** Phút công của một chuyến: từ xuất phát tới khi về, làm tròn phút (BR-34). */
export function laborMinutes(checkinAt: number, checkoutAt: number): number {
  return Math.max(0, Math.round((checkoutAt - checkinAt) / MINUTE_MS));
}
/** Tiền giờ công = phút × đơn giá giờ / 60, làm tròn đồng (TC-07). */
export function laborPay(minutes: number, hourlyRate: number): number {
  return Math.round((minutes * hourlyRate) / 60);
}
/** Thứ tự gợi ý tài xế: rảnh trước, quen tuyến, ít việc trong ngày (BR-30). */
export function rankDrivers(list: DriverSuggestionDto[]): DriverSuggestionDto[] {
  const score = (s: DriverSuggestionDto) => (s.free ? 100 : 0) + (s.routeMatch ? 10 : 0);
  return [...list].sort((a, b) => score(b) - score(a) || a.minutesThatDay - b.minutesThatDay || a.tripsThatDay - b.tripsThatDay || a.name.localeCompare(b.name));
}
/** Thứ tự gợi ý xe: rảnh trước, rồi xe nhỏ nhất (đỡ tốn nhiên liệu) (BR-30). */
export function rankVehicles(list: VehicleSuggestionDto[]): VehicleSuggestionDto[] {
  return [...list].sort((a, b) => Number(b.free) - Number(a.free) || a.payloadKg - b.payloadKg || a.name.localeCompare(b.name));
}
/** Nhiên liệu định mức của một chuyến, lít (một chữ số), để đối chiếu với số đổ thực tế (BR-41). */
export function fuelNorm(km: number, per100km: number): number {
  return Math.round((km * per100km) / 10) / 10;
}
/** Công suất xe trong kỳ: giờ chạy / (số ngày × giờ mỗi ngày), phần trăm một chữ số (BR-36). */
export function utilization(usedMinutes: number, days: number, hoursPerDay: number): number {
  const cap = days * hoursPerDay * 60;
  return cap > 0 ? Math.round((usedMinutes * 1000) / cap) / 10 : 0;
}
/** Tỷ lệ phần trăm một chữ số; mẫu số 0 thì null. */
export const rate = (n: number, d: number): number | null => (d > 0 ? Math.round((n * 1000) / d) / 10 : null);

// ---------- đối soát tài xế (BR-33, BR-41)
/**
 * Đối soát một tài xế: nộp tiền mặt thu hộ (cod) và được hoàn chi phí chuyến đã ứng (expense).
 * Số người dùng đang thấy gửi kèm: lệch thì báo tải lại. Thực nộp = cod − expense (âm: cơ sở trả lại tài xế).
 */
export const RemitInput = z.object({ clientKey, staffId: id, cod: money, expense: money, note: str(300).default('') }).refine((r) => r.cod > 0 || r.expense > 0, { message: 'Không có khoản nào cần đối soát' });
export interface CodDto {
  staff: { staffId: string; name: string; amount: number; count: number; expense: number; expenseCount: number; net: number; oldestAt: number }[];
  payments: { id: string; orderId: string; orderCode: string; staffId: string; method: PayMethod; amount: number; at: number }[];
  costs: TripCostDto[];
  remits: { id: string; staffId: string; name: string; cod: number; expense: number; amount: number; day: string; by: string | null; at: number; note: string }[];
}
