// SPDX-License-Identifier: GPL-3.0-or-later
// Tài khoản ngân hàng nhận tiền của người gửi (BR-35): tách trường ngân hàng (mã BIN), số tài khoản, chủ tài khoản
// để sinh VietQR khi chuyển trả. Dữ liệu cũ lưu cả cụm trong một chuỗi (vd. Vietcombank · 0123456789 · NGUYEN VAN A)
// vẫn đọc được: tự tách và nhận ra ngân hàng theo tên hoặc tên viết tắt.
import { buildVietQr, VN_BANKS } from './vietqr.ts';

export interface SenderBank {
  /** Mã BIN 6 số ('' khi chưa nhận ra ngân hàng). */
  bin: string;
  bankName: string;
  accountNo: string;
  accountName: string;
}

/** Bỏ dấu, chữ thường, chỉ giữ chữ và số. */
const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');

/** Tên viết tắt hay gặp (đã bỏ dấu, viết liền) → BIN. */
const ALIASES: Record<string, string> = {
  vcb: '970436',
  ngoaithuong: '970436',
  vietinbank: '970415',
  vietin: '970415',
  ctg: '970415',
  congthuong: '970415',
  bidv: '970418',
  dautuphattrien: '970418',
  agribank: '970405',
  agri: '970405',
  nongnghiep: '970405',
  tcb: '970407',
  techcom: '970407',
  mb: '970422',
  mbb: '970422',
  quandoi: '970422',
  vpb: '970432',
  tpb: '970423',
  tienphong: '970423',
  stb: '970403',
  sacom: '970403',
  hdb: '970437',
  seab: '970440',
  eib: '970431',
  lpb: '970449',
  lienviet: '970449',
  lienvietpostbank: '970449',
  namabank: '970428',
  baca: '970409',
};
const BY_NAME = new Map(VN_BANKS.map((b) => [norm(b.name), b.bin]));
const NAME_OF = new Map(VN_BANKS.map((b) => [b.bin, b.name]));

/** Nhận ra ngân hàng theo tên (có hay không có chữ Ngân hàng / NH phía trước). Không nhận ra → ''. */
export function bankBinOf(name: string): string {
  let n = norm(name).replace(/^(nganhang|nh)/, '').replace(/^tmcp/, '');
  if (!n) return '';
  if (n.endsWith('bank') && !BY_NAME.has(n) && !ALIASES[n]) n = n.slice(0, -4) || n;
  return BY_NAME.get(n) ?? ALIASES[n] ?? BY_NAME.get(n + 'bank') ?? '';
}

const isAccountNo = (s: string) => /^[0-9A-Za-z]{4,19}$/.test(s) && /\d{4}/.test(s);

/** Tách chuỗi cũ một dòng: ngân hàng, số tài khoản, chủ tài khoản theo bất kỳ thứ tự nào, ngăn bởi · | / , ; - hoặc xuống dòng. */
export function parseBankText(text: string): SenderBank {
  const parts = text
    .split(/\s*(?:·|\||\/|,|;|\n|\s-\s|:)\s*/)
    .map((p) => p.trim())
    .filter(Boolean);
  const out: SenderBank = { bin: '', bankName: '', accountNo: '', accountName: '' };
  const rest: string[] = [];
  for (const p0 of parts) {
    const p = p0.replace(/^(stk|so tk|số tk|tk|số tài khoản|ctk|chủ tk|chủ tài khoản)\s*/i, '').trim();
    if (!p) continue;
    const compact = p.replace(/[\s.]/g, '');
    if (!out.accountNo && isAccountNo(compact)) out.accountNo = compact;
    else if (!out.bin && bankBinOf(p)) {
      out.bin = bankBinOf(p);
      out.bankName = p;
    } else rest.push(p);
  }
  if (!out.bankName && rest.length > 1) out.bankName = rest.shift()!;
  out.accountName = rest.join(' ').toUpperCase();
  return out;
}

/**
 * Tài khoản của người gửi từ các trường đã lưu. Bản ghi cũ chỉ có một chuỗi trong tên ngân hàng (chưa tách số tài khoản)
 * thì tách chuỗi đó; chưa có BIN thì nhận ra theo tên ngân hàng.
 */
export function senderBankOf(f: { bankBin?: string; bankName: string; bankAccountNo: string; bankAccountName: string }): SenderBank | null {
  let b: SenderBank = { bin: /^\d{6}$/.test(f.bankBin ?? '') ? f.bankBin! : '', bankName: f.bankName.trim(), accountNo: f.bankAccountNo.replace(/[\s.]/g, ''), accountName: f.bankAccountName.trim() };
  if (!b.accountNo && b.bankName) {
    const p = parseBankText(b.bankName);
    b = { bin: b.bin || p.bin, bankName: p.bankName, accountNo: p.accountNo, accountName: b.accountName || p.accountName };
  }
  if (!b.bin && b.bankName) b.bin = bankBinOf(b.bankName);
  if (b.bin && !b.bankName) b.bankName = NAME_OF.get(b.bin) ?? '';
  if (!b.bankName && !b.accountNo && !b.accountName) return null;
  return b;
}

/** Một dòng hiển thị: ngân hàng · số tài khoản · chủ tài khoản. */
export function bankLine(b: SenderBank | null): string {
  return b ? [b.bankName, b.accountNo, b.accountName].filter(Boolean).join(' · ') : '';
}

/** Nội dung chuyển khoản VietQR: chữ không dấu, tối đa 25 ký tự. */
export function transferNote(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'D')
    .replace(/[^A-Za-z0-9 -]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 25);
}

/** Chuỗi VietQR để chuyển trả cho người gửi; null khi thiếu ngân hàng (BIN), số tài khoản, hoặc số tiền không dương. */
export function payoutVietQr(b: SenderBank | null, amount: number, note: string): string | null {
  if (!b || !b.bin || !b.accountNo || amount <= 0) return null;
  try {
    return buildVietQr({ bankBin: b.bin, accountNo: b.accountNo, amountMinor: amount, content: transferNote(note) });
  } catch {
    return null;
  }
}
