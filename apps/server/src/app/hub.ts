// SPDX-License-Identifier: GPL-3.0-or-later
// KHO (docs/02-dac-ta.md mục 2.2): quét nhận từng kiện vào kho (cân lại thì tính lại phí), phân tuyến,
// nhận lại kiện giao thất bại về kho; đơn giao thất bại về đủ kiện thì chờ giao lại hoặc chờ hoàn.
import type { z } from 'zod';
import { ORDER_STATUS_LABELS, type OrderStatus, type ScanInput, type ScanResultDto, type SortInput } from '@delivery/shared';
import type { Actor, AppContext } from '../core/context.ts';
import type { Row } from '../db/database.ts';
import { badRequest, conflict, notFound } from '../core/errors.ts';
import { requirePerm } from './perm.ts';
import { event, load, markReturning, parcelsOf, recomputeFee, scan, setStatus } from './orders.ts';

export function findParcel(ctx: AppContext, code: string): Row {
  const p = ctx.db.get<Row>('SELECT * FROM parcels WHERE code = ? COLLATE NOCASE', code.trim());
  if (!p) throw notFound(`Kiện ${code.trim()}`);
  return p;
}

function result(ctx: AppContext, parcel: Row, repeat: boolean, message: string): ScanResultDto {
  const o = ctx.db.get<Row>('SELECT o.id, o.code, o.status, r.name AS route_name, r.code AS route_code FROM orders o LEFT JOIN routes r ON r.id = o.route_id WHERE o.id = ?', parcel.order_id)!;
  const all = parcelsOf(ctx, o.id);
  return {
    ok: true,
    repeat,
    parcelCode: parcel.code,
    orderId: o.id,
    orderCode: o.code,
    status: o.status,
    routeName: o.route_name ?? '',
    routeCode: o.route_code ?? '',
    done: all.filter((p) => p.state !== 'pending').length,
    total: all.length,
    message,
  };
}

/**
 * Đơn giao thất bại đã có đủ kiện ở kho (không còn kiện trên xe): theo lựa chọn ở lần giao cuối,
 * hẹn lại thì về Đã phân tuyến chờ chuyến sau, hoàn hàng thì sang Chờ hoàn (BR-15, BR-16).
 */
export function settleBackInHub(ctx: AppContext, actor: Actor | null, orderId: string): void {
  const o = load(ctx, orderId);
  if (o.status !== 'failed') return;
  if (parcelsOf(ctx, orderId).some((p) => p.state === 'on_trip')) return;
  const last = ctx.db.get<Row>("SELECT action, retry_at FROM attempts WHERE order_id = ? AND result = 'failed' ORDER BY n DESC LIMIT 1", orderId);
  ctx.db.run('UPDATE orders SET trip_id = NULL WHERE id = ?', orderId);
  if (last?.action === 'return') markReturning(ctx, actor, o, 'Kiện đã về kho, chờ hoàn người gửi');
  else setStatus(ctx, actor, o, 'sorted', 'status', `Kiện đã về kho, chờ giao lại${last?.retry_at ? '' : ''}`);
}

/** Quét một kiện tại kho: nhận vào kho (BR-09) hoặc nhận lại kiện giao thất bại (BR-16). Quét lại không ghi trùng. */
export function scanAtHub(ctx: AppContext, actor: Actor, i: z.infer<typeof ScanInput>): ScanResultDto {
  requirePerm(actor, 'hub.scan');
  let out: ScanResultDto | null = null;
  ctx.db.tx(() => {
    const p = findParcel(ctx, i.code);
    const o = load(ctx, p.order_id);
    if (o.status === 'cancelled') throw conflict('ORDER_CANCELLED', `Đơn ${o.code} đã hủy`);
    const now = ctx.now();
    if (i.action === 'receive') {
      if (p.state === 'in_hub' && ['new', 'in_hub', 'sorted'].includes(o.status)) {
        out = result(ctx, p, true, 'Kiện này đã nhận vào kho');
        return;
      }
      if (p.state !== 'pending') throw conflict('WRONG_STATE', `Kiện ${p.code} đang ở trạng thái khác, dùng quét nhận lại hàng về kho`);
      // Cân lại: khác số khai thì cập nhật và tính lại phí (chỉ khi đơn chưa lên xe)
      if (i.weightG && i.weightG !== p.weight_g) {
        ctx.db.run('UPDATE parcels SET weight_g = ? WHERE id = ?', i.weightG, p.id);
        event(ctx, actor, o.id, 'scan', null, null, `Cân lại kiện ${p.code}: ${p.weight_g} → ${i.weightG} g`);
        recomputeFee(ctx, actor, o, `cân lại kiện ${p.code}`);
      }
      ctx.db.run("UPDATE parcels SET state = 'in_hub', updated_at = ? WHERE id = ?", now, p.id);
      scan(ctx, actor, p, 'receive', null, null);
      const left = parcelsOf(ctx, o.id).filter((x) => x.state === 'pending').length;
      if (!left && o.status === 'new') {
        ctx.db.run('UPDATE orders SET received_at = ? WHERE id = ?', now, o.id);
        setStatus(ctx, actor, o, 'in_hub', 'scan', 'Đã nhận đủ kiện vào kho');
      }
      out = result(ctx, { ...p, state: 'in_hub' }, false, left ? `Còn thiếu ${left} kiện của đơn` : 'Đủ kiện, chờ phân tuyến');
      return;
    }
    // Nhận lại kiện về kho
    if (p.state === 'in_hub') {
      out = result(ctx, p, true, 'Kiện này đã ở kho');
      return;
    }
    if (p.state !== 'on_trip') throw conflict('WRONG_STATE', `Kiện ${p.code} không ở trên xe`);
    const stop = ctx.db.get<Row>('SELECT s.state, t.status FROM trip_stops s JOIN trips t ON t.id = s.trip_id WHERE s.trip_id = ? AND s.order_id = ?', p.trip_id, o.id);
    if (stop && stop.state === 'pending' && stop.status === 'in_progress') throw conflict('STOP_OPEN', `Đơn ${o.code} chưa có kết quả giao trên chuyến, báo thất bại trước khi nhận lại`);
    ctx.db.run("UPDATE parcels SET state = 'in_hub', trip_id = NULL, holder_staff_id = NULL, updated_at = ? WHERE id = ?", now, p.id);
    scan(ctx, actor, p, 'return_hub', p.trip_id, p.holder_staff_id);
    settleBackInHub(ctx, actor, o.id);
    const after = load(ctx, o.id).status as OrderStatus;
    out = result(ctx, { ...p, state: 'in_hub' }, false, `Đã nhận lại về kho: ${ORDER_STATUS_LABELS[after]}`);
  });
  ctx.notify('orders', 'trips');
  return out!;
}

/** BR-10: phân tuyến đơn đã nhận vào kho (đổi tuyến thì tính lại phí). */
export function sortOrders(ctx: AppContext, actor: Actor, i: z.infer<typeof SortInput>): { sorted: number } {
  requirePerm(actor, 'hub.scan');
  const route = ctx.db.get<Row>('SELECT * FROM routes WHERE id = ?', i.routeId);
  if (!route) throw notFound('Tuyến');
  if (!route.active) throw badRequest(`Tuyến ${route.name} đã ngưng`);
  let n = 0;
  ctx.db.tx(() => {
    for (const id of new Set(i.orderIds)) {
      const o = load(ctx, id);
      if (!['in_hub', 'sorted'].includes(o.status)) throw conflict('NOT_IN_HUB', `Đơn ${o.code} chưa nhận đủ kiện vào kho hoặc đã lên xe`);
      if (ctx.db.get("SELECT 1 FROM trip_stops s JOIN trips t ON t.id = s.trip_id WHERE s.order_id = ? AND s.state = 'pending' AND t.status IN ('planned','in_progress')", id))
        throw conflict('ON_TRIP', `Đơn ${o.code} đã xếp lên chuyến, bỏ khỏi chuyến trước khi đổi tuyến`);
      const changed = o.route_id !== i.routeId;
      ctx.db.run('UPDATE orders SET route_id = ?, sorted_at = ? WHERE id = ?', i.routeId, ctx.now(), id);
      if (changed) recomputeFee(ctx, actor, { ...o, route_id: i.routeId }, `đổi sang tuyến ${route.name}`);
      for (const p of parcelsOf(ctx, id)) scan(ctx, actor, p, 'sort', null, null, route.name);
      if (o.status === 'in_hub') setStatus(ctx, actor, o, 'sorted', 'scan', `Phân tuyến ${route.name}`);
      else event(ctx, actor, id, 'scan', null, null, `Phân lại tuyến ${route.name}`);
      n++;
    }
  });
  ctx.notify('orders', 'trips');
  return { sorted: n };
}
