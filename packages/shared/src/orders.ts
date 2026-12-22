// SPDX-License-Identifier: GPL-3.0-or-later
// Nghiệp vụ GIAO HÀNG: vận đơn (người gửi, người nhận, địa chỉ, kiện, trọng lượng, phí, COD, yêu cầu giao),
// trạng thái đơn và kiện, lần giao (thành công có bằng chứng, thất bại có lý do), hoàn hàng, khiếu nại / mất / hỏng,
// đối soát người gửi (chuyển trả tiền thu hộ). docs/02-dac-ta.md.
// Tiền là số nguyên đồng, trọng lượng là số nguyên GAM, thời gian là mili-giây UTC.
import { z } from 'zod';
import type { SenderBank } from './bank.ts';
import { PAY_METHODS, type PayMethod } from './catalog.ts';

const str = (max: number) => z.string().trim().max(max);
const money = z.number().int().min(0).max(1_000_000_000);
const id = z.string().min(1).max(64);
const optId = z
  .string()
  .max(64)
  .nullish()
  .transform((v) => v || null);
const clientKey = z.string().min(8).max(64);
const optTime = z
  .number()
  .int()
  .min(0)
  .nullish()
  .transform((v) => v || null);
const phone = str(20).transform((v) => v.replace(/[^\d+]/g, ''));

// ---------- trạng thái đơn (BR-06)
export const ORDER_STATUSES = ['new', 'in_hub', 'sorted', 'out', 'failed', 'delivered', 'returning', 'returned', 'lost', 'cancelled'] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];
export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  new: 'Chờ nhận hàng',
  in_hub: 'Đã nhận vào kho',
  sorted: 'Đã phân tuyến',
  out: 'Đang giao',
  failed: 'Giao thất bại',
  delivered: 'Giao thành công',
  returning: 'Chờ hoàn hàng',
  returned: 'Đã hoàn người gửi',
  lost: 'Thất lạc',
  cancelled: 'Đã hủy',
};
export const ORDER_STATUS_COLORS: Record<OrderStatus, string> = {
  new: 'slate',
  in_hub: 'sky',
  sorted: 'violet',
  out: 'blue',
  failed: 'amber',
  delivered: 'emerald',
  returning: 'amber',
  returned: 'teal',
  lost: 'red',
  cancelled: 'slate',
};
export const OPEN_STATUSES: OrderStatus[] = ['new', 'in_hub', 'sorted', 'out', 'failed', 'returning'];
/** Đơn đã khép: không đổi trạng thái nữa, điều chỉnh tiền bằng khiếu nại / đối soát (BR-18). */
export const CLOSED_STATUSES: OrderStatus[] = ['delivered', 'returned', 'lost', 'cancelled'];
export const isClosed = (s: OrderStatus) => CLOSED_STATUSES.includes(s);
/** Đơn còn ở kho, chưa lên xe: được hủy, sửa COD tự do, phân tuyến, xếp chuyến (BR-10, BR-11, BR-19). */
export const IN_HUB_STATUSES: OrderStatus[] = ['new', 'in_hub', 'sorted'];

// ---------- trạng thái kiện (theo dõi từng kiện, BR-07)
export const PARCEL_STATES = ['pending', 'in_hub', 'on_trip', 'delivered', 'returned', 'lost'] as const;
export type ParcelState = (typeof PARCEL_STATES)[number];
export const PARCEL_STATE_LABELS: Record<ParcelState, string> = {
  pending: 'Chưa nhận',
  in_hub: 'Trong kho',
  on_trip: 'Trên xe',
  delivered: 'Đã giao',
  returned: 'Đã trả người gửi',
  lost: 'Thất lạc',
};
export const SCAN_KINDS = ['receive', 'sort', 'load', 'unload', 'handover', 'deliver', 'return_hub', 'return_sender', 'lost'] as const;
export type ScanKind = (typeof SCAN_KINDS)[number];
export const SCAN_KIND_LABELS: Record<ScanKind, string> = {
  receive: 'Quét nhận vào kho',
  sort: 'Phân tuyến',
  load: 'Quét lên xe',
  unload: 'Dỡ khỏi xe',
  handover: 'Bàn giao tài xế',
  deliver: 'Giao người nhận',
  return_hub: 'Nhận lại về kho',
  return_sender: 'Trả người gửi',
  lost: 'Ghi thất lạc',
};

// ---------- yêu cầu giao (BR-04)
export const INSPECT_OPTIONS = ['no', 'view', 'try'] as const;
export type InspectOption = (typeof INSPECT_OPTIONS)[number];
export const INSPECT_LABELS: Record<InspectOption, string> = { no: 'Không cho xem hàng', view: 'Cho xem hàng', try: 'Cho thử hàng' };
export const TIME_SLOTS = ['any', 'morning', 'afternoon', 'evening'] as const;
export type TimeSlot = (typeof TIME_SLOTS)[number];
export const TIME_SLOT_LABELS: Record<TimeSlot, string> = { any: 'Giờ nào cũng được', morning: 'Buổi sáng', afternoon: 'Buổi chiều', evening: 'Buổi tối' };
export const FEE_PAYERS = ['sender', 'receiver'] as const;
export type FeePayer = (typeof FEE_PAYERS)[number];
export const FEE_PAYER_LABELS: Record<FeePayer, string> = { sender: 'Người gửi trả phí', receiver: 'Người nhận trả phí' };

// ---------- kiện, phí (BR-08, BR-38)
export const ParcelInput = z.object({
  /** Trọng lượng thực, gam (1 g – 100 kg). */
  weightG: z.number().int().min(1, 'Nhập trọng lượng kiện').max(100_000, 'Một kiện nặng tối đa 100 kg'),
  /** Kích thước, cm (0 = không đo): để tính trọng lượng quy đổi. */
  lengthCm: z.number().int().min(0).max(300).default(0),
  widthCm: z.number().int().min(0).max(300).default(0),
  heightCm: z.number().int().min(0).max(300).default(0),
  note: str(200).default(''),
});
export type ParcelIn = z.infer<typeof ParcelInput>;

/** Trọng lượng quy đổi của kiện, gam = D × R × C (cm) × 1000 / hệ số (làm tròn lên); 0 khi không đo. */
export function volumetricG(p: Pick<ParcelIn, 'lengthCm' | 'widthCm' | 'heightCm'>, divisor: number): number {
  if (!p.lengthCm || !p.widthCm || !p.heightCm || divisor <= 0) return 0;
  return Math.ceil((p.lengthCm * p.widthCm * p.heightCm * 1000) / divisor);
}
/** Trọng lượng tính cước của cả đơn: tổng từng kiện max(thực, quy đổi) (BR-08). */
export function chargeWeightG(parcels: Pick<ParcelIn, 'weightG' | 'lengthCm' | 'widthCm' | 'heightCm'>[], divisor: number): number {
  return parcels.reduce((a, p) => a + Math.max(p.weightG, volumetricG(p, divisor)), 0);
}
export interface FeeRule {
  baseFee: number;
  extraPerKg: number;
  /** Mức trọng lượng đã tính trong phí cơ bản, gam. */
  baseWeightG: number;
  /** Phí thu hộ: phần nghìn trên tiền thu hộ, tối thiểu codFeeMin; 0 khi không thu hộ. */
  codFeePermille: number;
  codFeeMin: number;
  /** Phụ phí giao nhanh. */
  expressFee: number;
}
export interface FeeQuote {
  shipping: number;
  codFee: number;
  express: number;
  total: number;
}
/**
 * Phí giao (BR-08) = phí tuyến cho tới mức cơ bản + (số kg vượt, làm tròn lên) × phí mỗi kg
 * + phí thu hộ (phần nghìn × COD, tối thiểu mức sàn) + phụ phí giao nhanh.
 */
export function quoteFee(rule: FeeRule, chargeG: number, cod: number, express: boolean): FeeQuote {
  const over = Math.max(0, chargeG - rule.baseWeightG);
  const shipping = rule.baseFee + Math.ceil(over / 1000) * rule.extraPerKg;
  const codFee = cod > 0 ? Math.max(rule.codFeeMin, Math.round((cod * rule.codFeePermille) / 1000)) : 0;
  const ex = express ? rule.expressFee : 0;
  return { shipping, codFee, express: ex, total: shipping + codFee + ex };
}
/** Phí của đơn sau phụ phí và giảm phí (BR-21). */
export const feeTotal = (o: { fee: number; surcharge: number; discount: number }) => Math.max(0, o.fee + o.surcharge - o.discount);
/** Số tài xế phải thu của người nhận khi giao (BR-13) = COD + phí nếu người nhận trả phí. */
export const collectAmount = (o: { cod: number; feePayer: FeePayer; fee: number; surcharge: number; discount: number }) => o.cod + (o.feePayer === 'receiver' ? feeTotal(o) : 0);
/** Phí hoàn hàng = phần trăm phí giao (Cài đặt), làm tròn lên nghìn đồng (BR-18). */
export const returnFeeOf = (fee: number, percent: number) => (percent > 0 && fee > 0 ? Math.ceil((fee * percent) / 100 / 1000) * 1000 : 0);

/**
 * Số tiền của một đơn trong đối soát người gửi (BR-35), dương là trả người gửi, âm là người gửi còn nợ:
 * - giao thành công: COD − phí (nếu người gửi trả phí) + phí đã trả trước;
 * - đã hoàn: người gửi chịu phí giao và phí hoàn, trừ phần đã trả trước;
 * - thất lạc: không tính phí, trả lại phí đã trả trước (bồi thường đi riêng theo khiếu nại).
 */
export function settleAmount(o: { status: OrderStatus; cod: number; feePayer: FeePayer; fee: number; surcharge: number; discount: number; returnFee: number; feePaid: number }): number {
  const f = feeTotal(o);
  if (o.status === 'delivered') return o.cod - (o.feePayer === 'sender' ? f : 0) + o.feePaid;
  if (o.status === 'returned') return o.feePaid - f - o.returnFee;
  if (o.status === 'lost') return o.feePaid;
  return 0;
}

// ---------- tạo, sửa đơn (BR-01, BR-20)
const receiver = {
  receiverName: str(80).min(1, 'Nhập tên người nhận'),
  receiverPhone: phone.pipe(z.string().min(8, 'Nhập số điện thoại người nhận')),
  receiverAddress: str(300).min(1, 'Nhập địa chỉ giao'),
  routeId: optId,
  /** Yêu cầu giao: cho xem hàng, gọi trước, khung giờ, hạn giao, ghi chú cho tài xế. */
  inspect: z.enum(INSPECT_OPTIONS).default('view'),
  callBefore: z.boolean().default(true),
  timeSlot: z.enum(TIME_SLOTS).default('any'),
  dueAt: optTime,
  deliveryNote: str(500).default(''),
  content: str(200).default(''),
  /** Giá trị hàng khai (để giới hạn bồi thường, BR-37). */
  declaredValue: money.default(0),
};
export const OrderCreateInput = z.object({
  clientKey,
  /** Người gửi: chọn khách có sẵn hoặc nhập tên + số điện thoại (số đã có thì gắn vào khách cũ). */
  senderId: optId,
  senderName: str(80).default(''),
  senderPhone: phone.default(''),
  senderAddress: str(300).default(''),
  ...receiver,
  parcels: z.array(ParcelInput).min(1, 'Đơn cần ít nhất một kiện').max(50, 'Một đơn tối đa 50 kiện'),
  cod: money.default(0),
  feePayer: z.enum(FEE_PAYERS).default('sender'),
  express: z.boolean().default(false),
  /** Người gửi trả phí ngay tại quầy (không bắt buộc). */
  feePaidMethod: z.enum(PAY_METHODS).nullish().transform((v) => v ?? null),
  /** Hàng đã ở kho (người gửi mang tới quầy): nhận luôn mọi kiện vào kho. */
  receivedNow: z.boolean().default(false),
});
export const OrderEditInput = z.object({
  from: z.enum(ORDER_STATUSES),
  ...receiver,
  cod: money,
  feePayer: z.enum(FEE_PAYERS),
  express: z.boolean().default(false),
  reason: str(300).min(1, 'Nhập lý do sửa đơn'),
});
/** Phụ phí, giảm phí (BR-21): cần quyền order.price và lý do. */
export const FeeAdjustInput = z.object({ surcharge: money, discount: money, reason: str(300).min(1, 'Nhập lý do') });
export const OrderCancelInput = z.object({ from: z.enum(ORDER_STATUSES), reason: str(300).min(1, 'Nhập lý do hủy') });
export const NoteInput = z.object({ note: str(1000).min(1, 'Nhập ghi chú') });
export const PHOTO_KINDS = ['intake', 'proof', 'failed', 'damage'] as const;
export type PhotoKind = (typeof PHOTO_KINDS)[number];
export const PHOTO_KIND_LABELS: Record<PhotoKind, string> = { intake: 'Lúc nhận hàng', proof: 'Bằng chứng giao', failed: 'Giao thất bại', damage: 'Hỏng, mất' };
export const PhotoInput = z.object({
  kind: z.enum(PHOTO_KINDS).default('intake'),
  /** data URL JPEG / PNG / WebP (BR-05). */
  dataUrl: z.string().max(2_100_000),
  caption: str(200).default(''),
});
/** Thu phí trước của người gửi tại quầy (BR-08). */
export const FeePaymentInput = z.object({ clientKey, method: z.enum(PAY_METHODS), amount: money.min(1, 'Nhập số tiền') });

// ---------- quét kiện tại kho (BR-09, BR-10, BR-16, BR-18)
export const SCAN_ACTIONS = ['receive', 'return_hub'] as const;
export const ScanInput = z.object({
  action: z.enum(SCAN_ACTIONS),
  code: str(40).min(1, 'Nhập hoặc quét mã kiện'),
  /** Cân lại lúc nhận vào kho, gam (0 = không cân). Khác số khai thì tính lại phí và ghi lịch sử. */
  weightG: z.number().int().min(0).max(100_000).default(0),
});
export interface ScanResultDto {
  ok: true;
  /** Đã quét trước đó (quét lại không ghi thêm). */
  repeat: boolean;
  parcelCode: string;
  orderId: string;
  orderCode: string;
  status: OrderStatus;
  routeName: string;
  routeCode: string;
  /** Số kiện đã nhận / tổng số kiện của đơn. */
  done: number;
  total: number;
  message: string;
}
export const SortInput = z.object({ orderIds: z.array(id).min(1).max(500), routeId: id });

// ---------- lần giao (BR-13 → BR-15)
export const FAIL_REASONS = ['absent', 'unreachable', 'refused', 'wrong_address', 'reschedule', 'damaged', 'other'] as const;
export type FailReason = (typeof FAIL_REASONS)[number];
export const FAIL_REASON_LABELS: Record<FailReason, string> = {
  absent: 'Người nhận vắng nhà',
  unreachable: 'Không liên lạc được',
  refused: 'Người nhận từ chối nhận',
  wrong_address: 'Sai địa chỉ, sai số điện thoại',
  reschedule: 'Người nhận hẹn ngày khác',
  damaged: 'Hàng hỏng, người nhận không nhận',
  other: 'Lý do khác',
};
export const DeliverInput = z.object({
  clientKey,
  /** Trạng thái đơn đang thấy (chống bấm trên màn cũ, BR-06). */
  from: z.enum(ORDER_STATUSES),
  receivedBy: str(80).min(1, 'Nhập tên người nhận hàng'),
  relation: str(60).default(''),
  /** Ảnh bằng chứng giao (data URL), bắt buộc nếu Cài đặt yêu cầu. */
  photo: z.string().max(2_100_000).default(''),
  /** Số tiền đã thu của người nhận: phải đúng số phải thu (BR-13). */
  collected: money.default(0),
  method: z.enum(PAY_METHODS).default('cash'),
  note: str(300).default(''),
});
export const FailInput = z.object({
  clientKey,
  from: z.enum(ORDER_STATUSES),
  reason: z.enum(FAIL_REASONS),
  note: str(300).default(''),
  /** Hẹn giao lại (kèm giờ hẹn, không bắt buộc) hoặc hoàn hàng về người gửi (BR-15). */
  action: z.enum(['retry', 'return']),
  retryAt: optTime,
  photo: z.string().max(2_100_000).default(''),
});
export interface AttemptDto {
  id: string;
  n: number;
  tripId: string;
  tripCode: string;
  driverName: string;
  result: 'delivered' | 'failed';
  reason: FailReason | null;
  action: 'retry' | 'return' | null;
  retryAt: number | null;
  receivedBy: string;
  relation: string;
  collected: number;
  method: PayMethod | null;
  photoId: string | null;
  note: string;
  by: string | null;
  at: number;
}

// ---------- hoàn hàng (BR-18)
export const ReturnSenderInput = z.object({ clientKey, from: z.enum(ORDER_STATUSES), receivedBy: str(80).min(1, 'Nhập tên người nhận lại hàng'), note: str(300).default('') });
/** Người gửi yêu cầu chuyển đơn đang chờ giao lại sang hoàn hàng (BR-15). */
export const ToReturnInput = z.object({ from: z.enum(ORDER_STATUSES), reason: str(300).min(1, 'Nhập lý do hoàn hàng') });

// ---------- khiếu nại, mất, hỏng (BR-37)
export const CLAIM_KINDS = ['damage', 'loss', 'complaint'] as const;
export type ClaimKind = (typeof CLAIM_KINDS)[number];
export const CLAIM_KIND_LABELS: Record<ClaimKind, string> = { damage: 'Hàng hỏng', loss: 'Thất lạc', complaint: 'Khiếu nại khác' };
export const CLAIM_STATES = ['open', 'accepted', 'rejected'] as const;
export type ClaimState = (typeof CLAIM_STATES)[number];
export const CLAIM_STATE_LABELS: Record<ClaimState, string> = { open: 'Chờ xử lý', accepted: 'Chấp nhận bồi thường', rejected: 'Từ chối' };
export const ClaimInput = z.object({
  clientKey,
  kind: z.enum(CLAIM_KINDS),
  parcelId: optId,
  description: str(500).min(1, 'Mô tả khiếu nại'),
  /** Số tiền người gửi đề nghị bồi thường. */
  requested: money.default(0),
});
export const ClaimDecideInput = z.object({
  from: z.enum(CLAIM_STATES),
  decision: z.enum(['accepted', 'rejected']),
  amount: money.default(0),
  /** Người chịu trách nhiệm và số tiền trừ vào tiền công của họ (ghi khoản phạt). */
  responsibleStaffId: optId,
  deductAmount: money.default(0),
  reason: str(300).min(1, 'Nhập lý do quyết định'),
});
/** Mức bồi thường tối đa của một đơn: giá trị hàng khai; không khai thì mức tối đa trong Cài đặt (BR-36). */
export function compensationCap(declaredValue: number, maxCompensation: number): number {
  return declaredValue > 0 ? declaredValue : Math.max(0, maxCompensation);
}
export interface ClaimDto {
  id: string;
  orderId: string;
  orderCode: string;
  senderName: string;
  parcelCode: string | null;
  kind: ClaimKind;
  description: string;
  requested: number;
  state: ClaimState;
  amount: number;
  /** Giá trị hàng khai của đơn (0 = không khai). */
  declaredValue: number;
  /** Mức bồi thường tối đa: giá trị khai, không khai thì theo Cài đặt (BR-36). */
  cap: number;
  responsibleName: string | null;
  deductAmount: number;
  reason: string;
  /** Đã đưa vào đối soát người gửi (không sửa được nữa). */
  settled: boolean;
  by: string | null;
  at: number;
  decidedBy: string | null;
  decidedAt: number | null;
}
export const ClaimListQuery = z.object({ state: z.enum([...CLAIM_STATES, 'all']).default('open') });

// ---------- đối soát người gửi, chuyển trả tiền (BR-35)
export interface PayoutLineDto {
  orderId: string;
  orderCode: string;
  status: OrderStatus;
  receiverName: string;
  cod: number;
  fee: number;
  returnFee: number;
  feePaid: number;
  amount: number;
  closedAt: number;
}
export interface PayoutClaimLineDto {
  claimId: string;
  orderId: string;
  orderCode: string;
  kind: ClaimKind;
  amount: number;
}
export interface PayoutSenderDto {
  customerId: string;
  name: string;
  phone: string;
  bank: string;
  /** Tài khoản đã tách trường để sinh VietQR (BR-35). */
  bankInfo: SenderBank | null;
  lines: PayoutLineDto[];
  claims: PayoutClaimLineDto[];
  /** Đơn đã khép nhưng chưa đối soát được: tiền mặt còn ở tài xế, hoặc còn khiếu nại chờ xử lý. */
  waiting: { orderId: string; orderCode: string; why: 'cod_held' | 'claim_open'; amount: number }[];
  total: number;
}
export interface PayoutDto {
  id: string;
  code: string;
  customerId: string;
  name: string;
  orders: number;
  cod: number;
  fees: number;
  compensation: number;
  amount: number;
  method: PayMethod;
  day: string;
  note: string;
  by: string | null;
  at: number;
}
export interface PayoutsDto {
  senders: PayoutSenderDto[];
  history: PayoutDto[];
}
export const PayoutInput = z.object({
  clientKey,
  customerId: id,
  /** Đơn và khiếu nại đang thấy; máy chủ tính lại, lệch thì báo tải lại (STALE). */
  orderIds: z.array(id).max(2000),
  claimIds: z.array(id).max(500).default([]),
  amount: z.number().int().min(-1_000_000_000).max(1_000_000_000),
  method: z.enum(PAY_METHODS).default('transfer'),
  note: str(300).default(''),
});
export interface PayoutDetailDto extends PayoutDto {
  lines: PayoutLineDto[];
  claims: PayoutClaimLineDto[];
  phone: string;
  bank: string;
  bankInfo: SenderBank | null;
}

// ---------- danh sách, chi tiết
export const ORDER_FILTERS = ['open', 'new', 'hub', 'out', 'failed', 'returning', 'late', 'delivered', 'returned', 'cancelled', 'all'] as const;
export type OrderFilter = (typeof ORDER_FILTERS)[number];
export const ORDER_FILTER_LABELS: Record<OrderFilter, string> = {
  open: 'Đang xử lý',
  new: 'Chờ nhận hàng',
  hub: 'Trong kho',
  out: 'Đang giao',
  failed: 'Giao thất bại',
  returning: 'Chờ hoàn',
  late: 'Trễ hạn',
  delivered: 'Giao thành công',
  returned: 'Đã hoàn',
  cancelled: 'Đã hủy',
  all: 'Tất cả',
};
export const OrderListQuery = z.object({
  filter: z.enum(ORDER_FILTERS).default('open'),
  q: str(80).default(''),
  routeId: z.string().max(64).optional(),
  senderId: z.string().max(64).optional(),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  limit: z.coerce.number().int().min(1).max(500).default(200),
});
export interface OrderListItemDto {
  id: string;
  code: string;
  day: string;
  status: OrderStatus;
  senderId: string;
  senderName: string;
  senderPhone: string;
  receiverName: string;
  receiverPhone: string;
  receiverAddress: string;
  routeId: string | null;
  routeName: string;
  routeCode: string;
  parcels: number;
  weightG: number;
  chargeG: number;
  cod: number;
  feePayer: FeePayer;
  fee: number;
  feeTotal: number;
  collect: number;
  express: boolean;
  attempts: number;
  retryAt: number | null;
  dueAt: number | null;
  /** Quá hạn giao (hạn khách yêu cầu hoặc cam kết của tuyến) mà chưa giao xong. */
  late: boolean;
  tripId: string | null;
  tripCode: string | null;
  driverName: string | null;
  createdAt: number;
  closedAt: number | null;
  settled: boolean;
}
export interface ParcelDto {
  id: string;
  code: string;
  seq: number;
  weightG: number;
  lengthCm: number;
  widthCm: number;
  heightCm: number;
  note: string;
  state: ParcelState;
  holderName: string | null;
}
export interface ScanDto {
  id: string;
  parcelCode: string;
  kind: ScanKind;
  tripCode: string | null;
  staffName: string | null;
  note: string;
  by: string | null;
  at: number;
}
export interface OrderPaymentDto {
  id: string;
  kind: 'fee' | 'collect' | 'refund';
  method: PayMethod;
  amount: number;
  collectorName: string | null;
  remitted: boolean;
  by: string | null;
  at: number;
}
export type OrderEventKind = 'create' | 'status' | 'edit' | 'fee' | 'scan' | 'trip' | 'attempt' | 'handover' | 'claim' | 'payment' | 'payout' | 'note' | 'photo' | 'cancel';
export interface OrderEventDto {
  id: string;
  kind: OrderEventKind;
  fromStatus: OrderStatus | null;
  toStatus: OrderStatus | null;
  note: string;
  by: string | null;
  at: number;
}
export interface OrderDto extends OrderListItemDto {
  senderAddress: string;
  senderBank: string;
  inspect: InspectOption;
  callBefore: boolean;
  timeSlot: TimeSlot;
  deliveryNote: string;
  content: string;
  declaredValue: number;
  shipping: number;
  codFee: number;
  expressFee: number;
  surcharge: number;
  discount: number;
  feeReason: string;
  returnFee: number;
  feePaid: number;
  codCollected: number;
  /** Số tiền tính vào đối soát người gửi (BR-35), khi đơn đã khép. */
  settleAmount: number;
  payoutId: string | null;
  receivedBy: string;
  cancelReason: string | null;
  parcelList: ParcelDto[];
  scans: ScanDto[];
  attemptList: AttemptDto[];
  payments: OrderPaymentDto[];
  claims: ClaimDto[];
  photos: { id: string; kind: PhotoKind; caption: string; at: number }[];
  events: OrderEventDto[];
}
export interface OrderCreateResultDto {
  order: OrderDto;
  /** Cảnh báo không chặn: nghi trùng đơn, người gửi có đơn hoàn gần đây… */
  warnings: string[];
}
export type StatusCounts = Record<OrderStatus, number> & { late: number; unsorted: number };
