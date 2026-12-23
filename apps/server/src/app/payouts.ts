// SPDX-License-Identifier: GPL-3.0-or-later
// ĐỐI SOÁT NGƯỜI GỬI (docs/02-dac-ta.md BR-35): đơn đã khép (giao thành công, hoàn, thất lạc) và bồi thường đã chấp nhận
// gom theo người gửi; chuyển trả = COD − phí (người gửi chịu) − phí hoàn + bồi thường. Tiền mặt tài xế chưa nộp,
// khiếu nại còn mở thì đơn chờ. Đã đối soát thì khóa; điều chỉnh sau bằng khiếu nại.
import type { z } from 'zod';
import { bankLine, feeTotal, senderBankOf, settleAmount, type PayoutClaimLineDto, type PayoutDetailDto, type PayoutDto, type PayoutInput, type PayoutLineDto, type PayoutSenderDto, type PayoutsDto } from '@delivery/shared';
import type { Actor, AppContext } from '../core/context.ts';
import type { Row } from '../db/database.ts';
import { badRequest, conflict, notFound } from '../core/errors.ts';
import { uuidv7 } from '../core/ids.ts';
import { requirePerm } from './perm.ts';
import { shopDay } from './shop.ts';
import { event, feePaid } from './orders.ts';

const bankInfoOf = (c: Row) => senderBankOf({ bankBin: c.bank_bin, bankName: c.bank_name, bankAccountNo: c.bank_account_no, bankAccountName: c.bank_account_name });
const bankOf = (c: Row) => bankLine(bankInfoOf(c));

function lineOf(ctx: AppContext, o: Row): PayoutLineDto {
  const paid = feePaid(ctx, o.id);
  const fee = feeTotal({ fee: o.fee, surcharge: o.surcharge, discount: o.discount });
  return {
    orderId: o.id,
    orderCode: o.code,
    status: o.status,
    receiverName: o.receiver_name,
    cod: o.status === 'delivered' ? o.cod : 0,
    fee: o.status === 'returned' || (o.status === 'delivered' && o.fee_payer === 'sender') ? fee : 0,
    returnFee: o.status === 'returned' ? o.return_fee : 0,
    feePaid: paid,
    amount: settleAmount({ status: o.status, cod: o.cod, feePayer: o.fee_payer, fee: o.fee, surcharge: o.surcharge, discount: o.discount, returnFee: o.return_fee, feePaid: paid }),
    closedAt: o.closed_at,
  };
}

/** Đơn và bồi thường đang chờ đối soát của một người gửi (null: tất cả). */
function pending(ctx: AppContext, customerId: string | null): PayoutSenderDto[] {
  const orders = ctx.db.all<Row>(
    `SELECT o.* FROM orders o WHERE o.status IN ('delivered','returned','lost') AND o.payout_id IS NULL ${customerId ? 'AND o.sender_id = ?' : ''} ORDER BY o.closed_at`,
    ...(customerId ? [customerId] : []),
  );
  const claims = ctx.db.all<Row>(
    `SELECT k.*, o.code, o.sender_id FROM claims k JOIN orders o ON o.id = k.order_id WHERE k.state = 'accepted' AND k.amount > 0 AND k.payout_id IS NULL ${customerId ? 'AND o.sender_id = ?' : ''} ORDER BY k.decided_at`,
    ...(customerId ? [customerId] : []),
  );
  const ids = new Set([...orders.map((o) => o.sender_id as string), ...claims.map((k) => k.sender_id as string)]);
  const out: PayoutSenderDto[] = [];
  for (const cid of ids) {
    const c = ctx.db.get<Row>('SELECT * FROM customers WHERE id = ?', cid)!;
    const s: PayoutSenderDto = { customerId: cid, name: c.name, phone: c.phone, bank: bankOf(c), bankInfo: bankInfoOf(c), lines: [], claims: [], waiting: [], total: 0 };
    for (const o of orders.filter((x) => x.sender_id === cid)) {
      const line = lineOf(ctx, o);
      if (ctx.db.get("SELECT 1 FROM claims WHERE order_id = ? AND state = 'open'", o.id)) s.waiting.push({ orderId: o.id, orderCode: o.code, why: 'claim_open', amount: line.amount });
      else if (ctx.db.get("SELECT 1 FROM order_payments WHERE order_id = ? AND kind = 'collect' AND collector_staff_id IS NOT NULL AND remit_id IS NULL", o.id))
        s.waiting.push({ orderId: o.id, orderCode: o.code, why: 'cod_held', amount: line.amount });
      else s.lines.push(line);
    }
    s.claims = claims.filter((k) => k.sender_id === cid).map((k): PayoutClaimLineDto => ({ claimId: k.id, orderId: k.order_id, orderCode: k.code, kind: k.kind, amount: k.amount }));
    s.total = s.lines.reduce((a, l) => a + l.amount, 0) + s.claims.reduce((a, l) => a + l.amount, 0);
    out.push(s);
  }
  return out.sort((a, b) => b.total - a.total);
}

function payoutDto(r: Row): PayoutDto {
  return {
    id: r.id,
    code: r.code,
    customerId: r.customer_id,
    name: r.c_name,
    orders: r.orders,
    cod: r.cod,
    fees: r.fees,
    compensation: r.compensation,
    amount: r.amount,
    method: r.method,
    day: r.day,
    note: r.note,
    by: r.by_name ?? null,
    at: r.created_at,
  };
}
const PAYOUT_SQL = 'SELECT p.*, c.name AS c_name, c.phone AS c_phone, c.bank_bin, c.bank_name, c.bank_account_no, c.bank_account_name, u.full_name AS by_name FROM payouts p JOIN customers c ON c.id = p.customer_id LEFT JOIN users u ON u.id = p.created_by';

export function listPayouts(ctx: AppContext, actor: Actor): PayoutsDto {
  requirePerm(actor, 'payout.manage');
  return { senders: pending(ctx, null), history: ctx.db.all<Row>(`${PAYOUT_SQL} ORDER BY p.created_at DESC LIMIT 100`).map(payoutDto) };
}

export function getPayout(ctx: AppContext, actor: Actor, id: string): PayoutDetailDto {
  requirePerm(actor, 'payout.manage');
  const r = ctx.db.get<Row>(`${PAYOUT_SQL} WHERE p.id = ?`, id);
  if (!r) throw notFound('Lần đối soát');
  return {
    ...payoutDto(r),
    phone: r.c_phone,
    bank: bankOf(r),
    bankInfo: bankInfoOf(r),
    lines: ctx.db.all<Row>('SELECT * FROM orders WHERE payout_id = ? ORDER BY closed_at', id).map((o) => lineOf(ctx, o)),
    claims: ctx.db.all<Row>('SELECT k.*, o.code FROM claims k JOIN orders o ON o.id = k.order_id WHERE k.payout_id = ?', id).map((k) => ({ claimId: k.id, orderId: k.order_id, orderCode: k.code, kind: k.kind, amount: k.amount })),
  };
}

/** Chốt đối soát một người gửi theo các đơn / bồi thường đang thấy; tổng máy chủ tính phải khớp (STALE). */
export function createPayout(ctx: AppContext, actor: Actor, i: z.infer<typeof PayoutInput>): PayoutDetailDto {
  requirePerm(actor, 'payout.manage');
  const dup = ctx.db.get<Row>('SELECT id FROM payouts WHERE client_key = ?', i.clientKey);
  if (dup) return getPayout(ctx, actor, dup.id);
  if (!i.orderIds.length && !i.claimIds.length) throw badRequest('Chọn ít nhất một đơn để đối soát');
  const id = uuidv7();
  ctx.db.tx(() => {
    const s = pending(ctx, i.customerId)[0];
    if (!s) throw conflict('STALE', 'Người gửi không còn đơn chờ đối soát, tải lại để xem');
    const lines = s.lines.filter((l) => i.orderIds.includes(l.orderId));
    const claims = s.claims.filter((k) => i.claimIds.includes(k.claimId));
    if (lines.length !== new Set(i.orderIds).size || claims.length !== new Set(i.claimIds).size) throw conflict('STALE', 'Có đơn đã đối soát hoặc chưa đủ điều kiện, tải lại để xem');
    const amount = lines.reduce((a, l) => a + l.amount, 0) + claims.reduce((a, k) => a + k.amount, 0);
    if (amount !== i.amount) throw conflict('STALE', `Số tiền đối soát là ${amount.toLocaleString('vi-VN')} đ, tải lại để xem`);
    const now = ctx.now();
    const day = shopDay(ctx, now);
    const prefix = `DS-${day.slice(2, 4)}${day.slice(5, 7)}${day.slice(8, 10)}-`;
    const last = ctx.db.get<Row>('SELECT code FROM payouts WHERE code LIKE ? ORDER BY code DESC LIMIT 1', `${prefix}%`)?.code as string | undefined;
    const code = `${prefix}${String(last ? Number(last.slice(prefix.length)) + 1 : 1).padStart(2, '0')}`;
    let cashId: string | null = null;
    if (amount !== 0) {
      cashId = uuidv7();
      ctx.db.run(
        'INSERT INTO cash_entries(id, day, kind, category, amount, method, note, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?)',
        cashId,
        day,
        amount > 0 ? 'out' : 'in',
        amount > 0 ? 'Chuyển trả người gửi' : 'Người gửi nộp phí',
        Math.abs(amount),
        i.method,
        `${code} ${s.name}`,
        actor.userId,
        now,
      );
    }
    ctx.db.run(
      'INSERT INTO payouts(id, code, customer_id, orders, cod, fees, compensation, amount, method, day, note, cash_entry_id, client_key, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      id,
      code,
      i.customerId,
      lines.length,
      lines.reduce((a, l) => a + l.cod, 0),
      lines.reduce((a, l) => a + l.fee + l.returnFee - l.feePaid, 0),
      claims.reduce((a, k) => a + k.amount, 0),
      amount,
      i.method,
      day,
      i.note,
      cashId,
      i.clientKey,
      actor.userId,
      now,
    );
    for (const l of lines) {
      ctx.db.run('UPDATE orders SET payout_id = ? WHERE id = ?', id, l.orderId);
      event(ctx, actor, l.orderId, 'payout', null, null, `Đối soát người gửi ${code}: ${l.amount.toLocaleString('vi-VN')} đ`);
    }
    for (const k of claims) ctx.db.run('UPDATE claims SET payout_id = ? WHERE id = ?', id, k.claimId);
    ctx.audit(actor, 'payout.create', 'payout', id, { customerId: i.customerId, amount, orders: lines.length });
  });
  ctx.notify('orders');
  return getPayout(ctx, actor, id);
}
