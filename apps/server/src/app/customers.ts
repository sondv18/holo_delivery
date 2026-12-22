// SPDX-License-Identifier: GPL-3.0-or-later
// Người gửi (khách hàng): tên, số điện thoại, địa chỉ lấy hàng, tài khoản nhận tiền thu hộ, lịch sử đơn, tiền chờ đối soát.
import type { z } from 'zod';
import { bankBinOf, roleCan, senderBankOf, settleAmount, VN_BANKS, type CustomerDto, type CustomerInput, type OrderListItemDto } from '@delivery/shared';
import type { Actor, AppContext } from '../core/context.ts';
import type { Row } from '../db/database.ts';
import { badRequest, conflict, notFound } from '../core/errors.ts';
import { uuidv7 } from '../core/ids.ts';
import { requirePerm } from './perm.ts';
import { feePaid, ordersOfCustomer } from './orders.ts';

const SELECT = `SELECT c.*,
  (SELECT COUNT(*) FROM orders o WHERE o.sender_id = c.id AND o.status <> 'cancelled') AS n_orders,
  (SELECT COUNT(*) FROM orders o WHERE o.sender_id = c.id AND o.status = 'delivered') AS n_delivered,
  (SELECT COUNT(*) FROM orders o WHERE o.sender_id = c.id AND o.status = 'returned') AS n_returned,
  (SELECT COALESCE(SUM(p.amount), 0) FROM payouts p WHERE p.customer_id = c.id) AS paid_out,
  (SELECT MAX(o.created_at) FROM orders o WHERE o.sender_id = c.id) AS last_at
  FROM customers c`;

function unsettled(ctx: AppContext, id: string): number {
  let s = 0;
  for (const o of ctx.db.all<Row>("SELECT * FROM orders WHERE sender_id = ? AND status IN ('delivered','returned','lost') AND payout_id IS NULL", id))
    s += settleAmount({ status: o.status, cod: o.cod, feePayer: o.fee_payer, fee: o.fee, surcharge: o.surcharge, discount: o.discount, returnFee: o.return_fee, feePaid: feePaid(ctx, o.id) });
  s += ctx.db.get<Row>("SELECT COALESCE(SUM(k.amount), 0) AS s FROM claims k JOIN orders o ON o.id = k.order_id WHERE o.sender_id = ? AND k.state = 'accepted' AND k.payout_id IS NULL", id)!.s as number;
  return s;
}

function dto(ctx: AppContext, r: Row): CustomerDto {
  return {
    id: r.id,
    name: r.name,
    phone: r.phone,
    address: r.address,
    bankBin: r.bank_bin,
    bankName: r.bank_name,
    bankAccountNo: r.bank_account_no,
    bankAccountName: r.bank_account_name,
    bank: senderBankOf({ bankBin: r.bank_bin, bankName: r.bank_name, bankAccountNo: r.bank_account_no, bankAccountName: r.bank_account_name }),
    note: r.note,
    orders: r.n_orders ?? 0,
    delivered: r.n_delivered ?? 0,
    returned: r.n_returned ?? 0,
    unsettled: unsettled(ctx, r.id),
    paidOut: r.paid_out ?? 0,
    lastOrderAt: r.last_at ?? null,
    createdAt: r.created_at,
  };
}

/** Tìm theo số điện thoại, tên hoặc địa chỉ. Trống: người gửi có đơn gần nhất. Người nhận đơn cũng tra được (để chọn người gửi). */
export function listCustomers(ctx: AppContext, actor: Actor, q: string): CustomerDto[] {
  if (!roleCan(actor.role, 'customer.manage')) requirePerm(actor, 'order.create');
  const s = q.trim();
  if (!s) return ctx.db.all<Row>(`${SELECT} ORDER BY COALESCE(last_at, c.created_at) DESC LIMIT 100`).map((r) => dto(ctx, r));
  const digits = s.replace(/\D/g, '');
  return ctx.db
    .all<Row>(
      `${SELECT} WHERE ${digits.length >= 3 ? 'c.phone LIKE ? OR ' : ''}c.name LIKE ? COLLATE NOCASE OR c.address LIKE ? COLLATE NOCASE ORDER BY COALESCE(last_at, c.created_at) DESC LIMIT 50`,
      ...(digits.length >= 3 ? [`%${digits}%`] : []),
      `%${s}%`,
      `%${s}%`,
    )
    .map((r) => dto(ctx, r));
}

export function getCustomer(ctx: AppContext, actor: Actor, id: string): CustomerDto & { recent: OrderListItemDto[] } {
  requirePerm(actor, 'customer.manage');
  const r = ctx.db.get<Row>(`${SELECT} WHERE c.id = ?`, id);
  if (!r) throw notFound('Người gửi');
  return { ...dto(ctx, r), recent: ordersOfCustomer(ctx, id) };
}

export function saveCustomer(ctx: AppContext, actor: Actor, id: string | null, i: z.infer<typeof CustomerInput>): CustomerDto {
  requirePerm(actor, 'customer.manage');
  if (!i.name && !i.phone) throw badRequest('Nhập tên hoặc số điện thoại người gửi');
  if (i.phone) {
    const dup = ctx.db.get<Row>('SELECT id, name FROM customers WHERE phone = ? AND id <> ?', i.phone, id ?? '');
    if (dup) throw conflict('PHONE_TAKEN', `Số điện thoại đã có ở người gửi ${dup.name || dup.id}`);
  }
  // Ngân hàng chọn từ danh sách (BIN) hoặc gõ tên: nhận ra BIN theo tên để sinh VietQR khi chuyển trả (BR-35)
  const bin = i.bankBin || bankBinOf(i.bankName);
  const bankName = i.bankName || VN_BANKS.find((b) => b.bin === bin)?.name || '';
  i = { ...i, bankAccountNo: i.bankAccountNo.replace(/[\s.]/g, '') };
  if (bin && i.bankAccountNo && !/^[0-9A-Za-z]{1,19}$/.test(i.bankAccountNo)) throw badRequest('Số tài khoản chỉ gồm chữ và số, tối đa 19 ký tự');
  const now = ctx.now();
  const cid = id ?? uuidv7();
  ctx.db.tx(() => {
    if (id) {
      const cur = ctx.db.get<Row>('SELECT * FROM customers WHERE id = ?', id);
      if (!cur) throw notFound('Người gửi');
      ctx.db.run(
        'UPDATE customers SET name=?, phone=?, address=?, bank_bin=?, bank_name=?, bank_account_no=?, bank_account_name=?, note=?, updated_at=? WHERE id=?',
        i.name,
        i.phone,
        i.address,
        bin,
        bankName,
        i.bankAccountNo,
        i.bankAccountName,
        i.note,
        now,
        id,
      );
      // Đổi tài khoản nhận tiền là thao tác nhạy cảm: ghi nhật ký giá trị cũ
      if (cur.bank_account_no !== i.bankAccountNo || cur.bank_bin !== bin)
        ctx.audit(actor, 'customer.bank', 'customer', id, { before: [cur.bank_bin, cur.bank_account_no].join(' '), after: [bin, i.bankAccountNo].join(' ') });
    } else
      ctx.db.run(
        'INSERT INTO customers(id, name, phone, address, bank_bin, bank_name, bank_account_no, bank_account_name, note, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
        cid,
        i.name,
        i.phone,
        i.address,
        bin,
        bankName,
        i.bankAccountNo,
        i.bankAccountName,
        i.note,
        now,
        now,
      );
    ctx.audit(actor, id ? 'customer.update' : 'customer.create', 'customer', cid, i);
  });
  return dto(ctx, ctx.db.get<Row>(`${SELECT} WHERE c.id = ?`, cid)!);
}
