// SPDX-License-Identifier: GPL-3.0-or-later
// VẬN ĐƠN (docs/02-dac-ta.md mục 2.1–2.2, 2.6): nhận đơn, kiện và phí, sửa đơn, phụ phí / giảm phí, hủy, thu phí tại quầy,
// chuyển sang hoàn hàng, trả hàng hoàn cho người gửi, ghi chú, ảnh, danh sách, chi tiết, lịch sử.
import type { z } from 'zod';
import {
  bankLine,
  senderBankOf,
  compensationCap,
  IN_HUB_STATUSES,
  roleCan,
  ORDER_STATUSES,
  ORDER_STATUS_LABELS,
  chargeWeightG,
  collectAmount,
  feeTotal,
  isClosed,
  normalizeSearch,
  quoteFee,
  returnFeeOf,
  settleAmount,
  type ClaimDto,
  type FeeAdjustInput,
  type FeePaymentInput,
  type FeeRule,
  type NoteInput,
  type OrderCancelInput,
  type OrderCreateInput,
  type OrderCreateResultDto,
  type OrderDto,
  type OrderEditInput,
  type OrderEventKind,
  type OrderListItemDto,
  type OrderListQuery,
  type OrderStatus,
  type ParcelIn,
  type PhotoInput,
  type ReturnSenderInput,
  type StatusCounts,
  type ToReturnInput,
} from '@delivery/shared';
import type { Actor, AppContext } from '../core/context.ts';
import type { Row } from '../db/database.ts';
import { AppError, badRequest, conflict, notFound } from '../core/errors.ts';
import { uuidv7 } from '../core/ids.ts';
import { requirePerm } from './perm.ts';
import { getShop, shopDay } from './shop.ts';

const HOUR_MS = 3_600_000;

// ---------- đọc
export function load(ctx: AppContext, id: string): Row {
  const o = ctx.db.get<Row>('SELECT * FROM orders WHERE id = ?', id);
  if (!o) throw notFound('Đơn');
  return o;
}

/** BR-06: người dùng gửi kèm trạng thái đang thấy; khác trạng thái thật thì báo tải lại. */
export function assertFrom(o: Row, from: OrderStatus): void {
  if (o.status !== from) throw conflict('STALE', `Đơn đã chuyển sang ${ORDER_STATUS_LABELS[o.status as OrderStatus]}, tải lại để xem`);
}
export function assertNotClosed(o: Row): void {
  if (isClosed(o.status)) throw conflict('ORDER_CLOSED', `Đơn đã ${ORDER_STATUS_LABELS[o.status as OrderStatus].toLowerCase()}, không sửa được nữa`);
}

/** BR-07: lịch sử đơn chỉ thêm. */
export function event(ctx: AppContext, actor: Actor | null, orderId: string, kind: OrderEventKind, from: OrderStatus | null, to: OrderStatus | null, note: string, meta?: unknown): void {
  ctx.db.run(
    'INSERT INTO order_events(id, order_id, kind, from_status, to_status, note, meta_json, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?)',
    uuidv7(),
    orderId,
    kind,
    from,
    to,
    note,
    meta === undefined ? null : JSON.stringify(meta),
    actor?.userId ?? null,
    ctx.now(),
  );
}

/** Đổi trạng thái đơn và ghi lịch sử; trạng thái khép (giao thành công, hoàn, thất lạc, hủy) ghi ngày khép. */
export function setStatus(ctx: AppContext, actor: Actor | null, o: Row, to: OrderStatus, kind: OrderEventKind, note: string, meta?: unknown): void {
  const now = ctx.now();
  const closing = ['delivered', 'returned', 'lost', 'cancelled'].includes(to);
  ctx.db.run(
    `UPDATE orders SET status = ?, status_at = ?, updated_by = ?, updated_at = ?${closing ? ', closed_at = ?, closed_day = ?' : ''} WHERE id = ?`,
    to,
    now,
    actor?.userId ?? null,
    now,
    ...(closing ? [now, shopDay(ctx, now)] : []),
    o.id,
  );
  event(ctx, actor, o.id, kind, o.status, to, note, meta);
  o.status = to;
}

/** Ghi một lần quét kiện (BR-07). */
export function scan(ctx: AppContext, actor: Actor | null, parcel: Row, kind: string, tripId: string | null, staffId: string | null, note = ''): void {
  ctx.db.run(
    'INSERT INTO parcel_scans(id, parcel_id, order_id, kind, trip_id, staff_id, note, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?)',
    uuidv7(),
    parcel.id,
    parcel.order_id,
    kind,
    tripId,
    staffId,
    note,
    actor?.userId ?? null,
    ctx.now(),
  );
}

export function parcelsOf(ctx: AppContext, orderId: string): Row[] {
  return ctx.db.all<Row>('SELECT * FROM parcels WHERE order_id = ? ORDER BY seq', orderId);
}

/** Phí đã người gửi trả trước (phí thu tại quầy trừ phần đã hoàn). */
export function feePaid(ctx: AppContext, orderId: string): number {
  return ctx.db.get<Row>("SELECT COALESCE(SUM(CASE WHEN kind = 'fee' THEN amount WHEN kind = 'refund' THEN -amount ELSE 0 END), 0) AS s FROM order_payments WHERE order_id = ?", orderId)!.s as number;
}

// ---------- phí (BR-08)
export function feeRule(ctx: AppContext, routeId: string): FeeRule {
  const r = ctx.db.get<Row>('SELECT * FROM routes WHERE id = ?', routeId);
  if (!r) throw notFound('Tuyến');
  const s = getShop(ctx);
  return { baseFee: r.base_fee, extraPerKg: r.extra_per_kg, baseWeightG: s.baseWeightG, codFeePermille: s.codFeePermille, codFeeMin: s.codFeeMin, expressFee: s.expressFee };
}
const parcelIn = (p: Row): ParcelIn => ({ weightG: p.weight_g, lengthCm: p.length_cm, widthCm: p.width_cm, heightCm: p.height_cm, note: p.note });

/** Tính lại trọng lượng và phí của đơn từ kiện, tuyến, COD, giao nhanh; ghi lịch sử nếu phí đổi. */
export function recomputeFee(ctx: AppContext, actor: Actor | null, o: Row, why: string): void {
  const parcels = parcelsOf(ctx, o.id).map(parcelIn);
  const weight = parcels.reduce((a, p) => a + p.weightG, 0);
  const charge = chargeWeightG(parcels, getShop(ctx).volumetricDivisor);
  const q = quoteFee(feeRule(ctx, o.route_id), charge, o.cod, !!o.express);
  ctx.db.run('UPDATE orders SET weight_g = ?, charge_g = ?, shipping = ?, cod_fee = ?, express_fee = ?, fee = ? WHERE id = ?', weight, charge, q.shipping, q.codFee, q.express, q.total, o.id);
  if (q.total !== o.fee) event(ctx, actor, o.id, 'fee', null, null, `Tính lại phí ${o.fee.toLocaleString('vi-VN')} → ${q.total.toLocaleString('vi-VN')} đ: ${why}`, { before: o.fee, after: q.total });
  Object.assign(o, { weight_g: weight, charge_g: charge, shipping: q.shipping, cod_fee: q.codFee, express_fee: q.express, fee: q.total });
}

function searchText(ctx: AppContext, o: Row): string {
  const c = ctx.db.get<Row>('SELECT name, phone FROM customers WHERE id = ?', o.sender_id)!;
  return normalizeSearch([o.code, o.receiver_name, o.receiver_phone, o.receiver_address, c.name, c.phone, o.content].join(' '));
}

const LIST_SQL = `SELECT o.*, c.name AS s_name, c.phone AS s_phone, c.bank_bin, c.bank_name, c.bank_account_no, c.bank_account_name,
  r.name AS route_name, r.code AS route_code, r.sla_hours,
  (SELECT COUNT(*) FROM parcels p WHERE p.order_id = o.id) AS n_parcels,
  t.code AS trip_code, ds.name AS driver_name
  FROM orders o JOIN customers c ON c.id = o.sender_id LEFT JOIN routes r ON r.id = o.route_id
  LEFT JOIN trips t ON t.id = o.trip_id LEFT JOIN staff ds ON ds.id = t.driver_staff_id`;
/** Hạn giao: hạn khách yêu cầu, không có thì giờ vào kho + số giờ cam kết của tuyến. */
const DEADLINE = 'COALESCE(o.due_at, CASE WHEN r.sla_hours > 0 AND o.received_at IS NOT NULL THEN o.received_at + r.sla_hours * 3600000 END)';
const LATE_OPEN = "o.status IN ('new','in_hub','sorted','out','failed')";

function deadlineOf(r: Row): number | null {
  if (r.due_at) return r.due_at;
  if (r.sla_hours > 0 && r.received_at) return r.received_at + r.sla_hours * HOUR_MS;
  return null;
}

export function listItem(ctx: AppContext, r: Row): OrderListItemDto {
  const dl = deadlineOf(r);
  const o = { cod: r.cod, feePayer: r.fee_payer, fee: r.fee, surcharge: r.surcharge, discount: r.discount };
  return {
    id: r.id,
    code: r.code,
    day: r.day,
    status: r.status,
    senderId: r.sender_id,
    senderName: r.s_name,
    senderPhone: r.s_phone,
    receiverName: r.receiver_name,
    receiverPhone: r.receiver_phone,
    receiverAddress: r.receiver_address,
    routeId: r.route_id ?? null,
    routeName: r.route_name ?? '',
    routeCode: r.route_code ?? '',
    parcels: r.n_parcels,
    weightG: r.weight_g,
    chargeG: r.charge_g,
    cod: r.cod,
    feePayer: r.fee_payer,
    fee: r.fee,
    feeTotal: feeTotal(o),
    collect: collectAmount(o),
    express: !!r.express,
    attempts: r.attempts,
    retryAt: r.retry_at ?? null,
    dueAt: dl,
    late: ['new', 'in_hub', 'sorted', 'out', 'failed'].includes(r.status) && dl !== null && dl < ctx.now(),
    tripId: r.trip_id ?? null,
    tripCode: r.trip_code ?? null,
    driverName: r.driver_name ?? null,
    createdAt: r.created_at,
    closedAt: r.closed_at ?? null,
    settled: !!r.payout_id,
  };
}

export function listOrders(ctx: AppContext, actor: Actor, q: z.infer<typeof OrderListQuery>): OrderListItemDto[] {
  requirePerm(actor, 'order.view');
  const where: string[] = [];
  const p: (string | number)[] = [];
  const f: Record<string, string> = {
    open: "o.status IN ('new','in_hub','sorted','out','failed','returning')",
    new: "o.status = 'new'",
    hub: "o.status IN ('in_hub','sorted')",
    out: "o.status = 'out'",
    failed: "o.status = 'failed' OR (o.status = 'sorted' AND o.attempts > 0)",
    returning: "o.status = 'returning'",
    late: `${LATE_OPEN} AND ${DEADLINE} < ${ctx.now()}`,
    delivered: "o.status = 'delivered'",
    returned: "o.status = 'returned'",
    cancelled: "o.status IN ('cancelled','lost')",
    all: '1 = 1',
  };
  where.push(`(${f[q.filter]})`);
  // Tài xế chỉ thấy đơn trên chuyến của mình
  if (!roleCan(actor.role, 'hub.scan') && !roleCan(actor.role, 'dispatch.manage')) {
    const me = ctx.db.get<Row>('SELECT id FROM staff WHERE user_id = ?', actor.userId);
    where.push('EXISTS (SELECT 1 FROM trip_stops s JOIN trips t2 ON t2.id = s.trip_id WHERE s.order_id = o.id AND t2.driver_staff_id = ?)');
    p.push((me?.id as string) ?? '-');
  }
  if (q.q) {
    const digits = q.q.replace(/\D/g, '');
    where.push(`(o.search_text LIKE ?${digits.length >= 4 ? ' OR o.receiver_phone LIKE ? OR c.phone LIKE ?' : ''})`);
    p.push(`%${normalizeSearch(q.q)}%`, ...(digits.length >= 4 ? [`%${digits}%`, `%${digits}%`] : []));
  }
  if (q.routeId) {
    where.push('o.route_id = ?');
    p.push(q.routeId);
  }
  if (q.senderId) {
    where.push('o.sender_id = ?');
    p.push(q.senderId);
  }
  if (q.from) {
    where.push('o.day >= ?');
    p.push(q.from);
  }
  if (q.to) {
    where.push('o.day <= ?');
    p.push(q.to);
  }
  return ctx.db.all<Row>(`${LIST_SQL} WHERE ${where.join(' AND ')} ORDER BY o.created_at DESC LIMIT ?`, ...p, q.limit).map((r) => listItem(ctx, r));
}

export function ordersOfCustomer(ctx: AppContext, customerId: string): OrderListItemDto[] {
  return ctx.db.all<Row>(`${LIST_SQL} WHERE o.sender_id = ? ORDER BY o.created_at DESC LIMIT 100`, customerId).map((r) => listItem(ctx, r));
}

export function statusCounts(ctx: AppContext): StatusCounts {
  const out = Object.fromEntries(ORDER_STATUSES.map((s) => [s, 0])) as StatusCounts;
  for (const r of ctx.db.all<Row>('SELECT status, COUNT(*) AS n FROM orders GROUP BY status')) out[r.status as OrderStatus] = r.n;
  out.late = ctx.db.get<Row>(`SELECT COUNT(*) AS n FROM orders o LEFT JOIN routes r ON r.id = o.route_id WHERE ${LATE_OPEN} AND ${DEADLINE} < ?`, ctx.now())!.n as number;
  out.unsorted = out.in_hub;
  return out;
}

export function claimDtos(ctx: AppContext, where: string, ...p: (string | number)[]): ClaimDto[] {
  const maxComp = getShop(ctx).maxCompensation;
  return ctx.db
    .all<Row>(
      `SELECT k.*, o.code AS order_code, o.declared_value, c.name AS sender_name, pc.code AS parcel_code, s.name AS resp_name, u.full_name AS by_name, d.full_name AS decided_name
       FROM claims k JOIN orders o ON o.id = k.order_id JOIN customers c ON c.id = o.sender_id LEFT JOIN parcels pc ON pc.id = k.parcel_id
       LEFT JOIN staff s ON s.id = k.responsible_staff_id LEFT JOIN users u ON u.id = k.created_by LEFT JOIN users d ON d.id = k.decided_by
       WHERE ${where} ORDER BY k.created_at DESC LIMIT 300`,
      ...p,
    )
    .map((k) => ({
      id: k.id,
      orderId: k.order_id,
      orderCode: k.order_code,
      senderName: k.sender_name,
      parcelCode: k.parcel_code ?? null,
      kind: k.kind,
      description: k.description,
      requested: k.requested,
      state: k.state,
      amount: k.amount,
      declaredValue: k.declared_value,
      cap: compensationCap(k.declared_value as number, maxComp),
      responsibleName: k.resp_name ?? null,
      deductAmount: k.deduct_amount,
      reason: k.reason,
      settled: !!k.payout_id,
      by: k.by_name ?? null,
      at: k.created_at,
      decidedBy: k.decided_name ?? null,
      decidedAt: k.decided_at ?? null,
    }));
}

export function getOrder(ctx: AppContext, actor: Actor, id: string): OrderDto {
  requirePerm(actor, 'order.view');
  return orderDto(ctx, id);
}

export function orderDto(ctx: AppContext, id: string): OrderDto {
  const r = ctx.db.get<Row>(`${LIST_SQL} WHERE o.id = ?`, id);
  if (!r) throw notFound('Đơn');
  const base = listItem(ctx, r);
  const paid = feePaid(ctx, id);
  const users = (uid: string | null) => (uid ? ((ctx.db.get<Row>('SELECT full_name FROM users WHERE id = ?', uid)?.full_name as string) ?? null) : null);
  const collected = ctx.db.get<Row>("SELECT COALESCE(SUM(amount), 0) AS s FROM order_payments WHERE order_id = ? AND kind = 'collect'", id)!.s as number;
  return {
    ...base,
    senderAddress: r.sender_address,
    senderBank: bankLine(senderBankOf({ bankBin: r.bank_bin, bankName: r.bank_name, bankAccountNo: r.bank_account_no, bankAccountName: r.bank_account_name })),
    inspect: r.inspect,
    callBefore: !!r.call_before,
    timeSlot: r.time_slot,
    deliveryNote: r.delivery_note,
    content: r.content,
    declaredValue: r.declared_value,
    shipping: r.shipping,
    codFee: r.cod_fee,
    expressFee: r.express_fee,
    surcharge: r.surcharge,
    discount: r.discount,
    feeReason: r.fee_reason,
    returnFee: r.return_fee,
    feePaid: paid,
    codCollected: collected,
    settleAmount: settleAmount({ status: r.status, cod: r.cod, feePayer: r.fee_payer, fee: r.fee, surcharge: r.surcharge, discount: r.discount, returnFee: r.return_fee, feePaid: paid }),
    payoutId: r.payout_id ?? null,
    receivedBy: r.received_by,
    cancelReason: r.cancel_reason ?? null,
    parcelList: ctx.db
      .all<Row>('SELECT p.*, s.name AS holder FROM parcels p LEFT JOIN staff s ON s.id = p.holder_staff_id WHERE p.order_id = ? ORDER BY p.seq', id)
      .map((p) => ({ id: p.id, code: p.code, seq: p.seq, weightG: p.weight_g, lengthCm: p.length_cm, widthCm: p.width_cm, heightCm: p.height_cm, note: p.note, state: p.state, holderName: p.holder ?? null })),
    scans: ctx.db
      .all<Row>(
        `SELECT x.*, p.code AS parcel_code, t.code AS trip_code, s.name AS staff_name, u.full_name AS by_name FROM parcel_scans x JOIN parcels p ON p.id = x.parcel_id
         LEFT JOIN trips t ON t.id = x.trip_id LEFT JOIN staff s ON s.id = x.staff_id LEFT JOIN users u ON u.id = x.created_by WHERE x.order_id = ? ORDER BY x.created_at DESC`,
        id,
      )
      .map((x) => ({ id: x.id, parcelCode: x.parcel_code, kind: x.kind, tripCode: x.trip_code ?? null, staffName: x.staff_name ?? null, note: x.note, by: x.by_name ?? null, at: x.created_at })),
    attemptList: ctx.db
      .all<Row>(
        'SELECT a.*, t.code AS trip_code, s.name AS driver_name, u.full_name AS by_name FROM attempts a JOIN trips t ON t.id = a.trip_id JOIN staff s ON s.id = a.staff_id LEFT JOIN users u ON u.id = a.created_by WHERE a.order_id = ? ORDER BY a.n',
        id,
      )
      .map((a) => ({
        id: a.id,
        n: a.n,
        tripId: a.trip_id,
        tripCode: a.trip_code,
        driverName: a.driver_name,
        result: a.result,
        reason: a.reason ?? null,
        action: a.action ?? null,
        retryAt: a.retry_at ?? null,
        receivedBy: a.received_by,
        relation: a.relation,
        collected: a.collected,
        method: a.method ?? null,
        photoId: a.photo_id ?? null,
        note: a.note,
        by: a.by_name ?? null,
        at: a.created_at,
      })),
    payments: ctx.db
      .all<Row>('SELECT p.*, s.name AS collector, u.full_name AS by_name FROM order_payments p LEFT JOIN staff s ON s.id = p.collector_staff_id LEFT JOIN users u ON u.id = p.created_by WHERE p.order_id = ? ORDER BY p.created_at', id)
      .map((p) => ({ id: p.id, kind: p.kind, method: p.method, amount: p.amount, collectorName: p.collector ?? null, remitted: !p.collector_staff_id || !!p.remit_id, by: p.by_name ?? null, at: p.created_at })),
    claims: claimDtos(ctx, 'k.order_id = ?', id),
    photos: ctx.db.all<Row>('SELECT id, kind, caption, created_at FROM order_photos WHERE order_id = ? ORDER BY created_at', id).map((p) => ({ id: p.id, kind: p.kind, caption: p.caption, at: p.created_at })),
    events: ctx.db
      .all<Row>('SELECT * FROM order_events WHERE order_id = ? ORDER BY created_at DESC, id DESC', id)
      .map((e) => ({ id: e.id, kind: e.kind, fromStatus: e.from_status ?? null, toStatus: e.to_status ?? null, note: e.note, by: users(e.created_by), at: e.created_at })),
  };
}

// ---------- nhận đơn (BR-01 → BR-04, BR-08)
/** Mã đơn theo ngày của cơ sở: GH-yyMMdd-NNN (BR-02). */
function nextCode(ctx: AppContext, day: string): string {
  const prefix = `GH-${day.slice(2, 4)}${day.slice(5, 7)}${day.slice(8, 10)}-`;
  const last = ctx.db.get<Row>('SELECT code FROM orders WHERE code LIKE ? ORDER BY code DESC LIMIT 1', `${prefix}%`)?.code as string | undefined;
  const n = last ? Number(last.slice(prefix.length)) + 1 : 1;
  return `${prefix}${String(n).padStart(3, '0')}`;
}

function senderOf(ctx: AppContext, i: z.infer<typeof OrderCreateInput>): string {
  if (i.senderId) {
    if (!ctx.db.get('SELECT 1 FROM customers WHERE id = ?', i.senderId)) throw notFound('Người gửi');
    return i.senderId;
  }
  if (!i.senderName && !i.senderPhone) throw badRequest('Nhập tên hoặc số điện thoại người gửi');
  if (i.senderPhone) {
    const c = ctx.db.get<Row>('SELECT id FROM customers WHERE phone = ?', i.senderPhone);
    if (c) return c.id;
  }
  const id = uuidv7();
  const now = ctx.now();
  ctx.db.run('INSERT INTO customers(id, name, phone, address, created_at, updated_at) VALUES (?,?,?,?,?,?)', id, i.senderName, i.senderPhone, i.senderAddress, now, now);
  return id;
}

function checkRoute(ctx: AppContext, routeId: string | null): string {
  if (!routeId) throw badRequest('Chọn tuyến giao');
  const r = ctx.db.get<Row>('SELECT active, name FROM routes WHERE id = ?', routeId);
  if (!r) throw notFound('Tuyến');
  if (!r.active) throw badRequest(`Tuyến ${r.name} đã ngưng`);
  return routeId;
}

export function createOrder(ctx: AppContext, actor: Actor, i: z.infer<typeof OrderCreateInput>): OrderCreateResultDto {
  requirePerm(actor, 'order.create');
  // BR-03: gửi lại cùng clientKey trả đơn cũ
  const dup = ctx.db.get<Row>('SELECT id FROM orders WHERE client_key = ?', i.clientKey);
  if (dup) return { order: orderDto(ctx, dup.id), warnings: [] };
  const routeId = checkRoute(ctx, i.routeId);
  const id = uuidv7();
  const warnings: string[] = [];
  ctx.db.tx(() => {
    const senderId = senderOf(ctx, i);
    const now = ctx.now();
    const day = shopDay(ctx, now);
    const code = nextCode(ctx, day);
    // BR-01: nghi trùng đơn (cùng người gửi, cùng số người nhận, cùng COD, trong ngày) chỉ cảnh báo
    const same = ctx.db.get<Row>("SELECT code FROM orders WHERE sender_id = ? AND receiver_phone = ? AND cod = ? AND day = ? AND status <> 'cancelled' LIMIT 1", senderId, i.receiverPhone, i.cod, day);
    if (same) warnings.push(`Có thể trùng đơn ${same.code} (cùng người nhận, cùng tiền thu hộ trong ngày)`);
    ctx.db.run(
      `INSERT INTO orders(id, code, day, status, status_at, sender_id, sender_address, receiver_name, receiver_phone, receiver_address, route_id, inspect, call_before, time_slot,
        due_at, delivery_note, content, declared_value, cod, fee_payer, express, client_key, created_by, created_at, updated_by, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      id,
      code,
      day,
      'new',
      now,
      senderId,
      i.senderAddress,
      i.receiverName,
      i.receiverPhone,
      i.receiverAddress,
      routeId,
      i.inspect,
      i.callBefore,
      i.timeSlot,
      i.dueAt,
      i.deliveryNote,
      i.content,
      i.declaredValue,
      i.cod,
      i.feePayer,
      i.express,
      i.clientKey,
      actor.userId,
      now,
      actor.userId,
      now,
    );
    i.parcels.forEach((p, k) =>
      ctx.db.run(
        'INSERT INTO parcels(id, order_id, seq, code, weight_g, length_cm, width_cm, height_cm, note, state, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
        uuidv7(),
        id,
        k + 1,
        `${code}-${k + 1}`,
        p.weightG,
        p.lengthCm,
        p.widthCm,
        p.heightCm,
        p.note,
        'pending',
        now,
      ),
    );
    const o = load(ctx, id);
    recomputeFee(ctx, null, o, 'tạo đơn');
    ctx.db.run('UPDATE orders SET search_text = ? WHERE id = ?', searchText(ctx, o), id);
    event(ctx, actor, id, 'create', null, 'new', `Nhận đơn ${i.parcels.length} kiện, phí ${o.fee.toLocaleString('vi-VN')} đ${i.cod ? `, thu hộ ${i.cod.toLocaleString('vi-VN')} đ` : ''}`);
    if (i.receivedNow) receiveAll(ctx, actor, o, 'Nhận tại quầy');
    if (i.feePaidMethod) {
      const amount = feeTotal({ fee: o.fee, surcharge: 0, discount: 0 });
      if (amount > 0) addFeePayment(ctx, actor, o, `${i.clientKey}:fee`, i.feePaidMethod, amount);
    }
  });
  ctx.notify('orders');
  return { order: orderDto(ctx, id), warnings };
}

/** Nhận đủ mọi kiện vào kho cùng lúc (hàng người gửi mang tới quầy). */
function receiveAll(ctx: AppContext, actor: Actor, o: Row, note: string): void {
  const now = ctx.now();
  for (const p of parcelsOf(ctx, o.id)) {
    ctx.db.run("UPDATE parcels SET state = 'in_hub', updated_at = ? WHERE id = ?", now, p.id);
    scan(ctx, actor, p, 'receive', null, null, note);
  }
  ctx.db.run('UPDATE orders SET received_at = ? WHERE id = ?', now, o.id);
  setStatus(ctx, actor, o, 'in_hub', 'scan', 'Đã nhận đủ kiện vào kho');
}

export function addFeePayment(ctx: AppContext, actor: Actor, o: Row, clientKey: string, method: string, amount: number): void {
  const due = feeTotal({ fee: o.fee, surcharge: o.surcharge ?? 0, discount: o.discount ?? 0 }) - feePaid(ctx, o.id);
  if (amount > due) throw badRequest(`Chỉ còn ${Math.max(0, due).toLocaleString('vi-VN')} đ phí chưa thu`);
  ctx.db.run(
    "INSERT INTO order_payments(id, order_id, kind, method, amount, day, client_key, created_by, created_at) VALUES (?,?,'fee',?,?,?,?,?,?)",
    uuidv7(),
    o.id,
    method,
    amount,
    shopDay(ctx),
    clientKey,
    actor.userId,
    ctx.now(),
  );
  event(ctx, actor, o.id, 'payment', null, null, `Người gửi trả phí ${amount.toLocaleString('vi-VN')} đ`);
}

/** Thu phí của người gửi tại quầy (BR-08). */
export function payFee(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof FeePaymentInput>): OrderDto {
  requirePerm(actor, 'order.create');
  if (ctx.db.get('SELECT 1 FROM order_payments WHERE client_key = ?', i.clientKey)) return orderDto(ctx, id);
  ctx.db.tx(() => {
    const o = load(ctx, id);
    if (['cancelled', 'lost'].includes(o.status) || o.payout_id) throw conflict('ORDER_CLOSED', 'Đơn đã khép hoặc đã đối soát');
    addFeePayment(ctx, actor, o, i.clientKey, i.method, i.amount);
  });
  ctx.notify('orders');
  return orderDto(ctx, id);
}

// ---------- sửa đơn, phí (BR-20, BR-21)
export function updateOrder(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof OrderEditInput>): OrderDto {
  requirePerm(actor, 'order.create');
  ctx.db.tx(() => {
    const o = load(ctx, id);
    assertFrom(o, i.from);
    assertNotClosed(o);
    const onRoad = ['out', 'failed'].includes(o.status);
    const routeId = checkRoute(ctx, i.routeId);
    if (onRoad && routeId !== o.route_id) throw conflict('ON_TRIP', 'Đơn đang trên xe, không đổi tuyến được; bỏ khỏi chuyến hoặc chờ về kho');
    // BR-20: đổi COD khi hàng đang trên xe là yêu cầu của người gửi, cần quyền sửa giá
    if (onRoad && i.cod !== o.cod) requirePerm(actor, 'order.price');
    const before = { receiverName: o.receiver_name, receiverPhone: o.receiver_phone, receiverAddress: o.receiver_address, routeId: o.route_id, cod: o.cod, feePayer: o.fee_payer, express: !!o.express };
    ctx.db.run(
      `UPDATE orders SET receiver_name=?, receiver_phone=?, receiver_address=?, route_id=?, inspect=?, call_before=?, time_slot=?, due_at=?, delivery_note=?, content=?,
        declared_value=?, cod=?, fee_payer=?, express=?, updated_by=?, updated_at=? WHERE id=?`,
      i.receiverName,
      i.receiverPhone,
      i.receiverAddress,
      routeId,
      i.inspect,
      i.callBefore,
      i.timeSlot,
      i.dueAt,
      i.deliveryNote,
      i.content,
      i.declaredValue,
      i.cod,
      i.feePayer,
      i.express,
      actor.userId,
      ctx.now(),
      id,
    );
    const changed = Object.entries(before)
      .filter(([k, v]) => (i as Record<string, unknown>)[k] !== v)
      .map(([k]) => k);
    event(ctx, actor, id, 'edit', null, null, `Sửa đơn (${changed.join(', ') || 'yêu cầu giao'}): ${i.reason}`, { before });
    ctx.audit(actor, 'order.update', 'order', id, { reason: i.reason, before });
    const fresh = load(ctx, id);
    if (fresh.route_id !== o.route_id || fresh.cod !== o.cod || fresh.express !== o.express) recomputeFee(ctx, actor, fresh, i.reason);
    ctx.db.run('UPDATE orders SET search_text = ? WHERE id = ?', searchText(ctx, fresh), id);
  });
  ctx.notify('orders', 'trips');
  return orderDto(ctx, id);
}

export function adjustFee(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof FeeAdjustInput>): OrderDto {
  requirePerm(actor, 'order.price');
  ctx.db.tx(() => {
    const o = load(ctx, id);
    if (o.payout_id) throw conflict('SETTLED', 'Đơn đã đối soát với người gửi, điều chỉnh bằng khiếu nại');
    if (['cancelled', 'lost'].includes(o.status)) throw conflict('ORDER_CLOSED', 'Đơn đã hủy hoặc thất lạc');
    if (o.status === 'delivered' && o.fee_payer === 'receiver') throw conflict('ORDER_CLOSED', 'Người nhận đã trả phí khi giao, không đổi phí được nữa');
    if (i.discount > o.fee + i.surcharge) throw badRequest('Giảm phí không lớn hơn phí giao');
    if (['out', 'failed'].includes(o.status) && o.fee_payer === 'receiver') throw conflict('ON_TRIP', 'Đơn đang trên xe, tài xế thu theo số đã in; đổi phí sau khi về kho');
    ctx.db.run('UPDATE orders SET surcharge = ?, discount = ?, fee_reason = ?, updated_by = ?, updated_at = ? WHERE id = ?', i.surcharge, i.discount, i.reason, actor.userId, ctx.now(), id);
    event(ctx, actor, id, 'fee', null, null, `Phụ phí ${i.surcharge.toLocaleString('vi-VN')} đ, giảm ${i.discount.toLocaleString('vi-VN')} đ: ${i.reason}`, { before: { surcharge: o.surcharge, discount: o.discount } });
    ctx.audit(actor, 'order.fee', 'order', id, { ...i, before: { surcharge: o.surcharge, discount: o.discount } });
  });
  ctx.notify('orders');
  return orderDto(ctx, id);
}

// ---------- hủy (BR-19)
export function cancelOrder(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof OrderCancelInput>): OrderDto {
  requirePerm(actor, 'order.cancel');
  ctx.db.tx(() => {
    const o = load(ctx, id);
    assertFrom(o, i.from);
    if (!IN_HUB_STATUSES.includes(o.status)) throw conflict('NOT_CANCELLABLE', 'Chỉ hủy được đơn chưa lên xe giao');
    const now = ctx.now();
    // Bỏ khỏi chuyến đã xếp (chưa xuất phát), kiện đã quét lên xe dỡ xuống
    for (const s of ctx.db.all<Row>("SELECT s.trip_id FROM trip_stops s JOIN trips t ON t.id = s.trip_id WHERE s.order_id = ? AND s.state = 'pending' AND t.status = 'planned'", id))
      ctx.db.run("UPDATE trip_stops SET state = 'removed' WHERE trip_id = ? AND order_id = ?", s.trip_id, id);
    for (const p of parcelsOf(ctx, id))
      if (p.trip_id) {
        ctx.db.run('UPDATE parcels SET trip_id = NULL, holder_staff_id = NULL, updated_at = ? WHERE id = ?', now, p.id);
        scan(ctx, actor, p, 'unload', p.trip_id, null, 'Hủy đơn');
      }
    // Phí người gửi đã trả trước thì hoàn lại
    const paid = feePaid(ctx, id);
    if (paid > 0) {
      const m = ctx.db.get<Row>("SELECT method FROM order_payments WHERE order_id = ? AND kind = 'fee' ORDER BY created_at DESC LIMIT 1", id)!.method;
      ctx.db.run(
        "INSERT INTO order_payments(id, order_id, kind, method, amount, note, day, created_by, created_at) VALUES (?,?,'refund',?,?,?,?,?,?)",
        uuidv7(),
        id,
        m,
        paid,
        i.reason,
        shopDay(ctx, now),
        actor.userId,
        now,
      );
    }
    ctx.db.run('UPDATE orders SET trip_id = NULL, cancel_reason = ?, cancelled_by = ? WHERE id = ?', i.reason, actor.userId, id);
    setStatus(ctx, actor, o, 'cancelled', 'cancel', `Hủy đơn: ${i.reason}${paid ? `, hoàn phí ${paid.toLocaleString('vi-VN')} đ` : ''}`);
    ctx.audit(actor, 'order.cancel', 'order', id, { reason: i.reason, refund: paid });
  });
  ctx.notify('orders', 'trips');
  return orderDto(ctx, id);
}

// ---------- hoàn hàng (BR-15, BR-18)
/** Đưa đơn sang Chờ hoàn: ghi phí hoàn theo Cài đặt. */
export function markReturning(ctx: AppContext, actor: Actor | null, o: Row, note: string): void {
  const fee = returnFeeOf(feeTotal({ fee: o.fee, surcharge: o.surcharge, discount: o.discount }), getShop(ctx).returnFeePercent);
  ctx.db.run('UPDATE orders SET return_fee = ?, retry_at = NULL WHERE id = ?', fee, o.id);
  setStatus(ctx, actor, o, 'returning', 'status', `${note}${fee ? `, phí hoàn ${fee.toLocaleString('vi-VN')} đ` : ''}`);
}

/** Người gửi yêu cầu không giao nữa: đơn đang ở kho chờ giao lại chuyển sang hoàn hàng. */
export function toReturn(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof ToReturnInput>): OrderDto {
  requirePerm(actor, 'order.create');
  ctx.db.tx(() => {
    const o = load(ctx, id);
    assertFrom(o, i.from);
    if (!['in_hub', 'sorted'].includes(o.status)) throw conflict('NOT_IN_HUB', 'Chỉ chuyển sang hoàn hàng khi đơn đang ở kho');
    if (ctx.db.get("SELECT 1 FROM trip_stops s JOIN trips t ON t.id = s.trip_id WHERE s.order_id = ? AND s.state = 'pending' AND t.status IN ('planned','in_progress')", id))
      throw conflict('ON_TRIP', 'Đơn đang nằm trên chuyến, bỏ khỏi chuyến trước');
    markReturning(ctx, actor, o, `Chuyển sang hoàn hàng: ${i.reason}`);
  });
  ctx.notify('orders');
  return orderDto(ctx, id);
}

/** BR-18: trả hàng hoàn cho người gửi khi mọi kiện đang ở kho. */
export function returnToSender(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof ReturnSenderInput>): OrderDto {
  requirePerm(actor, 'hub.scan');
  if (ctx.db.get("SELECT 1 FROM order_events WHERE order_id = ? AND kind = 'status' AND to_status = 'returned'", id)) return orderDto(ctx, id);
  ctx.db.tx(() => {
    const o = load(ctx, id);
    assertFrom(o, i.from);
    if (o.status !== 'returning') throw conflict('NOT_RETURNING', 'Đơn không ở trạng thái chờ hoàn');
    const away = parcelsOf(ctx, id).filter((p) => p.state !== 'in_hub' && p.state !== 'lost');
    if (away.length) throw conflict('PARCELS_NOT_IN_HUB', `Kiện chưa về kho: ${away.map((p) => p.code).join(', ')}`);
    const now = ctx.now();
    for (const p of parcelsOf(ctx, id).filter((x) => x.state === 'in_hub')) {
      ctx.db.run("UPDATE parcels SET state = 'returned', updated_at = ? WHERE id = ?", now, p.id);
      scan(ctx, actor, p, 'return_sender', null, null, i.receivedBy);
    }
    ctx.db.run('UPDATE orders SET received_by = ? WHERE id = ?', i.receivedBy, id);
    setStatus(ctx, actor, o, 'returned', 'status', `Đã trả hàng cho người gửi (${i.receivedBy})${i.note ? `: ${i.note}` : ''}`);
  });
  ctx.notify('orders');
  return orderDto(ctx, id);
}

// ---------- ghi chú, ảnh (BR-05)
export function addNote(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof NoteInput>): OrderDto {
  requirePerm(actor, 'order.view');
  load(ctx, id);
  event(ctx, actor, id, 'note', null, null, i.note);
  ctx.notify('orders');
  return orderDto(ctx, id);
}

const MAX_PHOTO_BYTES = 1_500_000;
const MAX_PHOTOS = 20;
/** Lưu ảnh (data URL) vào đơn, trả id ảnh. */
export function savePhoto(ctx: AppContext, actor: Actor, orderId: string, kind: string, dataUrl: string, caption: string, attemptId: string | null = null): string {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!m) throw badRequest('Ảnh phải là JPEG, PNG hoặc WebP');
  const data = Buffer.from(m[2]!, 'base64');
  if (data.length > MAX_PHOTO_BYTES) throw new AppError(413, 'TOO_LARGE', 'Ảnh tối đa 1,5 MB');
  const n = ctx.db.get<Row>('SELECT COUNT(*) AS n FROM order_photos WHERE order_id = ?', orderId)!.n as number;
  if (n >= MAX_PHOTOS) throw badRequest('Mỗi đơn tối đa 20 ảnh');
  const id = uuidv7();
  ctx.db.run('INSERT INTO order_photos(id, order_id, attempt_id, kind, mime, data, caption, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?)', id, orderId, attemptId, kind, m[1], data, caption, actor.userId, ctx.now());
  return id;
}

export function addPhoto(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof PhotoInput>): OrderDto {
  requirePerm(actor, 'order.view');
  ctx.db.tx(() => {
    load(ctx, id);
    savePhoto(ctx, actor, id, i.kind, i.dataUrl, i.caption);
    event(ctx, actor, id, 'photo', null, null, i.caption || 'Thêm ảnh');
  });
  ctx.notify('orders');
  return orderDto(ctx, id);
}

export function getPhoto(ctx: AppContext, actor: Actor, orderId: string, photoId: string): { mime: string; data: Buffer } {
  requirePerm(actor, 'order.view');
  const p = ctx.db.get<Row>('SELECT mime, data FROM order_photos WHERE id = ? AND order_id = ?', photoId, orderId);
  if (!p) throw notFound('Ảnh');
  return { mime: p.mime, data: Buffer.from(p.data as Uint8Array) };
}

/** Phí dự tính khi nhận đơn (giao diện xem trước; máy chủ vẫn tính lại khi lưu). */
export function previewFee(ctx: AppContext, actor: Actor, routeId: string, parcels: ParcelIn[], cod: number, express: boolean) {
  requirePerm(actor, 'order.view');
  const charge = chargeWeightG(parcels, getShop(ctx).volumetricDivisor);
  return { chargeG: charge, ...quoteFee(feeRule(ctx, routeId), charge, cod, express) };
}
