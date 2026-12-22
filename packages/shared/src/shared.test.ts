// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { bankBinOf, chargeWeightG, compensationCap, parseBankText, payoutVietQr, senderBankOf, transferNote, collectAmount, countWords, fuelNorm, laborMinutes, laborPay, normalizeSearch, overlaps, payrollNet, quoteFee, rankVehicles, returnFeeOf, roleCan, settleAmount, translate, utilization, volumetricG } from './index.ts';

describe('shared', () => {
  it('chuẩn hóa tìm kiếm và đếm chữ tiếng Việt', () => {
    expect(normalizeSearch('  Đường  Phố Hà Nội ')).toBe('duong pho ha noi');
    expect(countWords('Hai kiện hàng, dễ vỡ')).toBe(5);
  });

  it('quyền theo vai trò (đặc tả mục 9)', () => {
    expect(roleCan('owner', 'settings.manage')).toBe(true);
    expect(roleCan('manager', 'order.cancel')).toBe(true);
    expect(roleCan('manager', 'settings.manage')).toBe(false);
    expect(roleCan('dispatcher', 'order.create')).toBe(true);
    expect(roleCan('dispatcher', 'dispatch.manage')).toBe(true);
    expect(roleCan('dispatcher', 'payout.manage')).toBe(false);
    expect(roleCan('driver', 'trip.work')).toBe(true);
    expect(roleCan('driver', 'dispatch.manage')).toBe(false);
    expect(roleCan('driver', 'order.create')).toBe(false);
    expect(roleCan('hub', 'hub.scan')).toBe(true);
    expect(roleCan('hub', 'trip.work')).toBe(false);
  });

  it('BR-08 trọng lượng quy đổi, trọng lượng tính cước và phí giao', () => {
    // 40 × 30 × 30 cm / 6000 = 6 kg quy đổi
    expect(volumetricG({ lengthCm: 40, widthCm: 30, heightCm: 30 }, 6000)).toBe(6000);
    expect(volumetricG({ lengthCm: 0, widthCm: 30, heightCm: 30 }, 6000)).toBe(0);
    expect(
      chargeWeightG(
        [
          { weightG: 2500, lengthCm: 40, widthCm: 30, heightCm: 30 },
          { weightG: 1200, lengthCm: 0, widthCm: 0, heightCm: 0 },
        ],
        6000,
      ),
    ).toBe(7200);
    const rule = { baseFee: 25000, extraPerKg: 5000, baseWeightG: 2000, codFeePermille: 5, codFeeMin: 5000, expressFee: 15000 };
    // vượt 5,2 kg làm tròn lên 6 kg
    expect(quoteFee(rule, 7200, 0, false)).toEqual({ shipping: 55000, codFee: 0, express: 0, total: 55000 });
    expect(quoteFee(rule, 1500, 500000, false).codFee).toBe(5000);
    expect(quoteFee(rule, 2000, 3_000_000, true)).toEqual({ shipping: 25000, codFee: 15000, express: 15000, total: 55000 });
  });

  it('BR-13 tiền phải thu; BR-18 phí hoàn; BR-35 tiền đối soát người gửi', () => {
    const o = { cod: 300000, fee: 30000, surcharge: 5000, discount: 10000 };
    expect(collectAmount({ ...o, feePayer: 'receiver' })).toBe(325000);
    expect(collectAmount({ ...o, feePayer: 'sender' })).toBe(300000);
    expect(returnFeeOf(25000, 50)).toBe(13000);
    expect(returnFeeOf(25000, 0)).toBe(0);
    const base = { ...o, returnFee: 13000, feePaid: 0 };
    expect(settleAmount({ ...base, status: 'delivered', feePayer: 'sender' })).toBe(275000);
    expect(settleAmount({ ...base, status: 'delivered', feePayer: 'receiver' })).toBe(300000);
    expect(settleAmount({ ...base, status: 'delivered', feePayer: 'sender', feePaid: 25000 })).toBe(300000);
    expect(settleAmount({ ...base, status: 'returned', feePayer: 'receiver' })).toBe(-38000);
    expect(settleAmount({ ...base, status: 'lost', feePayer: 'sender', feePaid: 25000 })).toBe(25000);
    expect(settleAmount({ ...base, status: 'cancelled', feePayer: 'sender' })).toBe(0);
  });

  it('TC-01 tiền công thực nhận', () => {
    expect(payrollNet({ dropPay: 120000, hourlyPay: 300000, bonus: 50000, salary: 0, penalty: 20000, advance: 100000 })).toBe(350000);
  });

  it('BR-31 trùng lịch tính cả thời gian quay xe; BR-34 giờ công; BR-41 định mức nhiên liệu; BR-36 công suất xe', () => {
    const H = 3_600_000;
    expect(overlaps(8 * H, 10 * H, 10 * H, 11 * H)).toBe(false);
    expect(overlaps(8 * H, 10 * H, 10 * H, 11 * H, 30 * 60_000)).toBe(true);
    expect(overlaps(8 * H, 9 * H, 11 * H, 12 * H, 30 * 60_000)).toBe(false);
    expect(laborMinutes(0, 90 * 60_000 + 29_000)).toBe(90);
    expect(laborPay(90, 60000)).toBe(90000);
    expect(fuelNorm(37, 12)).toBe(4.4);
    expect(utilization(300, 1, 10)).toBe(50);
    expect(utilization(0, 0, 10)).toBe(0);
  });

  it('BR-30 gợi ý xe: rảnh trước, xe nhỏ nhất', () => {
    const v = (name: string, payloadKg: number, free: boolean) => ({ vehicleId: name, name, plate: '', payloadKg, free, conflict: null });
    const r = rankVehicles([v('Tải', 1500, true), v('Bận', 100, false), v('Máy', 100, true), v('Van', 700, true)]);
    expect(r.map((x) => x.name)).toEqual(['Máy', 'Van', 'Tải', 'Bận']);
  });

  it('dịch câu có tham số', () => {
    expect(translate('vi', 'Xin chào {name}', { name: 'An' })).toBe('Xin chào An');
  });

  it('BR-35 tài khoản người gửi tách trường, đọc được dữ liệu cũ một chuỗi, sinh VietQR', () => {
    expect(bankBinOf('Vietcombank')).toBe('970436');
    expect(bankBinOf('Ngân hàng VCB')).toBe('970436');
    expect(bankBinOf('mb bank')).toBe('970422');
    expect(bankBinOf('Ngân hàng TMCP Ngoại Thương')).toBe('970436');
    expect(bankBinOf('Ngân hàng lạ')).toBe('');
    expect(parseBankText('0123 456 789 - Techcombank - Nguyễn Văn A')).toEqual({ bin: '970407', bankName: 'Techcombank', accountNo: '0123456789', accountName: 'NGUYỄN VĂN A' });
    expect(parseBankText('STK: 99887766 | BIDV | CTK: LE THI B')).toEqual({ bin: '970418', bankName: 'BIDV', accountNo: '99887766', accountName: 'LE THI B' });
    // dữ liệu cũ: cả cụm nằm trong tên ngân hàng
    const old = senderBankOf({ bankName: 'ACB · 1234567 · TRAN C', bankAccountNo: '', bankAccountName: '' });
    expect(old).toEqual({ bin: '970416', bankName: 'ACB', accountNo: '1234567', accountName: 'TRAN C' });
    // dữ liệu mới: đã tách trường, có BIN
    expect(senderBankOf({ bankBin: '970422', bankName: '', bankAccountNo: '0011 2233', bankAccountName: 'X' })).toEqual({ bin: '970422', bankName: 'MB Bank', accountNo: '00112233', accountName: 'X' });
    expect(senderBankOf({ bankName: '', bankAccountNo: '', bankAccountName: '' })).toBeNull();
    expect(transferNote('Đối soát Shop Áo Đẹp 0911000001')).toBe('Doi soat Shop Ao Dep 0911');
    const qr = payoutVietQr(old, 245000, 'DS-261215-01')!;
    expect(qr).toContain('0006970416');
    expect(qr).toContain('01071234567');
    expect(qr).toContain('5406245000');
    expect(payoutVietQr(old, 0, 'x')).toBeNull();
    expect(payoutVietQr({ ...old!, bin: '' }, 1000, 'x')).toBeNull();
  });

  it('BR-37 mức trần bồi thường: giá trị khai, không khai thì theo Cài đặt', () => {
    expect(compensationCap(400000, 1_000_000)).toBe(400000);
    expect(compensationCap(5_000_000, 1_000_000)).toBe(5_000_000);
    expect(compensationCap(0, 1_000_000)).toBe(1_000_000);
  });
});
