// SPDX-License-Identifier: GPL-3.0-or-later
// Schema dữ liệu vào (Zod) và kiểu dữ liệu trả về (DTO) dùng chung cho server và giao diện.
import { z } from 'zod';
import type { Permission, SystemRole } from './roles.ts';

const str = (max: number) => z.string().trim().max(max);

export interface ApiErrorDto {
  code: string;
  message: string;
  details?: unknown;
  requestId?: string;
}

// ---------- xác thực
export const SetupInput = z.object({
  fullName: str(100).min(1),
  username: str(60).min(3).regex(/^[a-zA-Z0-9._@-]+$/, 'Tên đăng nhập chỉ gồm chữ không dấu, số và . _ @ -'),
  password: z.string().min(8, 'Mật khẩu tối thiểu 8 ký tự').max(200),
  setupToken: z.string().max(200).optional(),
});
export const LoginInput = z.object({ username: str(60).min(1), password: z.string().min(1).max(200) });
export const ChangePasswordInput = z.object({ current: z.string().min(1), next: z.string().min(8, 'Mật khẩu tối thiểu 8 ký tự').max(200) });

export interface MeDto {
  id: string;
  username: string;
  fullName: string;
  role: SystemRole;
  /** Quyền của vai trò, để giao diện ẩn/hiện chức năng (máy chủ vẫn kiểm lại). */
  permissions: Permission[];
  csrfToken: string;
}

// ---------- người dùng
export const UserInput = z.object({
  username: SetupInput.shape.username,
  fullName: str(100).min(1),
  role: z.enum(['manager', 'dispatcher', 'driver', 'hub']),
  password: z.string().min(8, 'Mật khẩu tối thiểu 8 ký tự').max(200).optional(),
  active: z.boolean().default(true),
});
export interface UserDto {
  id: string;
  username: string;
  fullName: string;
  role: SystemRole;
  active: boolean;
  lastLoginAt: number | null;
  createdAt: number;
}

// ---------- thông tin cơ sở
export const ShopInput = z.object({
  name: str(120).min(1, 'Nhập tên cơ sở'),
  address: str(300).default(''),
  phone: str(30).default(''),
  /** Múi giờ tính ngày của phiếu và lịch; trống = múi giờ của máy chạy phần mềm. */
  timezone: str(60).default(''),
  /** Tài khoản nhận chuyển khoản (hiện mã VietQR trên phiếu). */
  bankBin: str(6).default(''),
  bankAccountNo: str(19).default(''),
  bankAccountName: str(60).default(''),
  /** Khổ giấy in phiếu (máy in nhiệt) và có tự in sau khi nhận yêu cầu không. */
  paperWidth: z.enum(['80', '58']).default('80'),
  autoPrint: z.boolean().default(false),
  /** Lời cảm ơn cuối phiếu in. */
  receiptFooter: str(200).default(''),
  /** Thời gian quay xe tối thiểu giữa hai chuyến của cùng tài xế hoặc cùng xe, phút (BR-31). */
  travelBufferMin: z.number().int().min(0).max(240).default(15),
  /** Độ dài mặc định một chuyến giao, phút (gợi ý khi xếp chuyến). */
  tripMinutes: z.number().int().min(30).max(840).default(240),
  /** Trọng lượng đã tính trong phí cơ bản của tuyến, gam (BR-08). */
  baseWeightG: z.number().int().min(0).max(100_000).default(2000),
  /** Hệ số quy đổi thể tích: kg = D × R × C (cm) / hệ số; 0 = không quy đổi (BR-08). */
  volumetricDivisor: z.number().int().min(0).max(20_000).default(6000),
  /** Phí thu hộ: phần nghìn trên tiền COD và mức tối thiểu (BR-08). */
  codFeePermille: z.number().int().min(0).max(100).default(5),
  codFeeMin: z.number().int().min(0).max(1_000_000).default(5000),
  /** Phụ phí giao nhanh (BR-08). */
  expressFee: z.number().int().min(0).max(10_000_000).default(15000),
  /** Phí hoàn hàng, phần trăm phí giao (BR-18). */
  returnFeePercent: z.number().int().min(0).max(200).default(50),
  /** Số lần giao tối đa trước khi bắt buộc hoàn hàng (BR-15). */
  maxAttempts: z.number().int().min(1).max(10).default(3),
  /** Bắt buộc ảnh bằng chứng khi giao thành công (BR-13). */
  requireProofPhoto: z.boolean().default(false),
  /** Mức bồi thường tối đa khi người gửi không khai giá trị hàng, đồng (BR-37). */
  maxCompensation: z.number().int().min(0).max(1_000_000_000).default(1_000_000),
  /** Số giờ một xe chạy được mỗi ngày, để tính công suất xe (BR-36). */
  vehicleHoursPerDay: z.number().int().min(1).max(24).default(10),
  /** Điều khoản in trên tem vận đơn và biên bản đối soát (hàng cấm gửi, bồi thường…). */
  intakeTerms: str(1000).default(''),
});
export type ShopDto = z.infer<typeof ShopInput>;
