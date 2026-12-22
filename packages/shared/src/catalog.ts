// SPDX-License-Identifier: GPL-3.0-or-later
// Danh mục của đơn vị giao hàng: TUYẾN giao (kèm bảng phí), nhân viên (tài xế, nhân viên kho), xe,
// cách trả tiền, hàm ngày giờ theo múi giờ cơ sở. docs/02-dac-ta.md mục 2.1 và mục 4.
// Tiền là số nguyên đồng, trọng lượng là số nguyên GAM, thời gian là mili-giây UTC.
import { z } from 'zod';

const str = (max: number) => z.string().trim().max(max);
const money = z.number().int().min(0).max(1_000_000_000);
const optId = z
  .string()
  .max(64)
  .nullish()
  .transform((v) => v || null);

// ---------- tuyến giao và bảng phí (BR-04, BR-08)
export const RouteInput = z.object({
  name: str(80).min(1, 'Nhập tên tuyến'),
  /** Mã ngắn in trên tem để phân loại nhanh (ví dụ Q1, TD). */
  code: str(10).default(''),
  /** Khu vực, phường xã thuộc tuyến (ghi chú cho người phân loại). */
  note: str(300).default(''),
  /** Phí giao cơ bản cho tới mức trọng lượng cơ bản (Cài đặt), đồng. */
  baseFee: money,
  /** Phí mỗi kg vượt mức cơ bản (làm tròn lên kg), đồng. */
  extraPerKg: money.default(0),
  /** Số giờ cam kết giao từ lúc hàng vào kho (0 = không cam kết), để báo cáo giao đúng hạn. */
  slaHours: z.number().int().min(0).max(720).default(0),
  sort: z.number().int().min(0).max(100000).default(0),
  active: z.boolean().default(true),
});
export interface RouteDto extends z.infer<typeof RouteInput> {
  id: string;
}

// ---------- nhân viên
export const StaffInput = z.object({
  name: str(80).min(1, 'Nhập tên nhân viên'),
  phone: str(30).default(''),
  /** Tài khoản đăng nhập của chính nhân viên (không bắt buộc): để thấy chuyến, tiền công của mình. */
  userId: optId,
  sort: z.number().int().min(0).max(100000).default(0),
  active: z.boolean().default(true),
  /** Tài xế giao hàng: mới được xếp làm tài xế của chuyến (BR-30). */
  isDriver: z.boolean().default(true),
  /** Tuyến quen (id) để gợi ý tài xế khi xếp chuyến. */
  routeIds: z.array(z.string().min(1).max(64)).max(100).default([]),
  /** Đơn giá giờ công, đồng/giờ (0 = không tính theo giờ) (TC-07). */
  hourlyRate: money.default(0),
  /** Tiền công mỗi đơn giao thành công, đồng (TC-01). */
  perDrop: money.default(0),
});
export interface StaffDto extends z.infer<typeof StaffInput> {
  id: string;
}

// ---------- xe
export const VEHICLE_KINDS = ['motorbike', 'van', 'truck'] as const;
export type VehicleKind = (typeof VEHICLE_KINDS)[number];
export const VEHICLE_KIND_LABELS: Record<VehicleKind, string> = { motorbike: 'Xe máy', van: 'Xe tải nhỏ', truck: 'Xe tải' };
export const VehicleInput = z.object({
  name: str(80).min(1, 'Nhập tên xe'),
  kind: z.enum(VEHICLE_KINDS).default('motorbike'),
  plate: str(20).default(''),
  /** Tải trọng, kg (cảnh báo khi hàng trên chuyến nặng hơn). */
  payloadKg: z.number().int().min(1, 'Nhập tải trọng').max(100_000),
  /** Định mức nhiên liệu, lít / 100 km. */
  fuelPer100km: z.number().int().min(0).max(100).default(0),
  note: str(300).default(''),
  sort: z.number().int().min(0).max(100000).default(0),
  active: z.boolean().default(true),
});
export interface VehicleDto extends z.infer<typeof VehicleInput> {
  id: string;
}

// ---------- cách trả tiền
export const PAY_METHODS = ['cash', 'transfer', 'card'] as const;
export type PayMethod = (typeof PAY_METHODS)[number];
export const PAY_METHOD_LABELS: Record<PayMethod, string> = { cash: 'Tiền mặt', transfer: 'Chuyển khoản', card: 'Thẻ' };

/** Ngày yyyy-mm-dd theo múi giờ (không phụ thuộc múi giờ của máy). */
export function dayOf(ms: number, timeZone?: string): string {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: timeZone || undefined, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(ms));
  const get = (k: string) => p.find((x) => x.type === k)!.value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/** Ngày giờ (yyyy-mm-dd hh:mm, 24 giờ) theo múi giờ cho trước; không có thì theo giờ máy. */
export function dateTimeOf(ms: number, timeZone?: string): string {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: timeZone || undefined, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(ms));
  const get = (k: string) => p.find((x) => x.type === k)!.value;
  return `${get('year')}-${get('month')}-${get('day')} ${get('hour')}:${get('minute')}`;
}

/** Gam → kg một chữ số thập phân (để hiển thị). */
export const toKg = (g: number) => Math.round(g / 100) / 10;
