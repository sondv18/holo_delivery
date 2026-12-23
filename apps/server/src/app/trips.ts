// SPDX-License-Identifier: GPL-3.0-or-later
// ĐIỀU PHỐI CHUYẾN GIAO (docs/02-dac-ta.md mục 2.3–2.5): xếp chuyến (tuyến, tài xế, xe) chống trùng lịch, thêm / bỏ đơn,
// quét kiện lên xe, xuất phát, giao thành công có bằng chứng / thất bại có lý do, không xác nhận giao trùng,
// chuyển tài xế có bàn giao, kết thúc chuyến nhận lại kiện, giờ công, chi phí chuyến, đối soát tài xế.
// Chống trùng lịch tài xế và xe, quét kiện lên xe, giao, thất bại, bàn giao, kết thúc chuyến, đối soát tài xế.
import type { z } from 'zod';
import {
  BUSY_TRIP,
  MAX_TRIP_MS,
  TRIP_COST_LABELS,
  FAIL_REASON_LABELS,
  collectAmount,
  laborMinutes,
  laborPay,
  rankDrivers,
  rankVehicles,
  roleCan,
  type CodDto,
  type DeliverInput,
  type DriverSuggestionDto,
  type FailInput,
  type FinishInput,
  type HandoverInput,
  type LaborEditInput,
  type LoadScanInput,
  type RemitInput,
  type StartInput,
  type StopRemoveInput,
  type StopsAddInput,
  type SuggestQuery,
  type TripBoardDto,
  type TripCancelInput,
  type TripCostDto,
  type TripCostInput,
  type TripDto,
  type TripInput,
  type TripResultDto,
  type TripsQuery,
  type TripUpdateInput,
  type VehicleSuggestionDto,
} from '@delivery/shared';
import type { Actor, AppContext } from '../core/context.ts';
import type { Row } from '../db/database.ts';
import { badRequest, conflict, forbidden, notFound } from '../core/errors.ts';
import { uuidv7 } from '../core/ids.ts';
import { requirePerm } from './perm.ts';
import { getShop, shopDateTime, shopDay } from './shop.ts';
import { assertOpen } from './payroll.ts';
import { assertFrom, event, listItem, load, parcelsOf, savePhoto, scan, setStatus } from './orders.ts';
import { findParcel, settleBackInHub } from './hub.ts';
import { insertClaim } from './claims.ts';

const DAY_MS = 86_400_000;
const busy = BUSY_TRIP.map((s) => `'${s}'`).join(',');
const inQ = (ids: string[]) => ids.map(() => '?').join(',');

// ---------- đọc
const TRIP_SQL = `SELECT t.*, r.name AS route_name, s.name AS driver_name, h.name AS vehicle_name, h.plate AS vehicle_plate, h.payload_kg
  FROM trips t JOIN staff s ON s.id = t.driver_staff_id LEFT JOIN routes r ON r.id = t.route_id LEFT JOIN vehicles h ON h.id = t.vehicle_id`;

const staffNames = (ctx: AppContext) => new Map(ctx.db.all<Row>('SELECT id, name FROM staff').map((s) => [s.id as string, s.name as string]));
const userNames = (ctx: AppContext) => new Map(ctx.db.all<Row>('SELECT id, full_name FROM users').map((u) => [u.id as string, u.full_name as string]));

function costDto(r: Row, names: Map<string, string>, users: Map<string, string>): TripCostDto {
  return {
    id: r.id,
    tripId: r.trip_id,
    tripCode: r.trip_code ?? '',
    kind: r.kind,
    amount: r.amount,
    liters: r.liters,
    paidBy: r.paid_by,
    staffId: r.staff_id ?? null,
    staffName: r.staff_id ? (names.get(r.staff_id) ?? '') : '',
    note: r.note,
    settled: !!r.remit_id,
    by: r.created_by ? (users.get(r.created_by) ?? null) : null,
    at: r.created_at,
  };
}

function toDtos(ctx: AppContext, rows: Row[]): TripDto[] {
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id as string);
  const stops = ctx.db.all<Row>(
    `SELECT s.*, o.code, o.status AS o_status, o.receiver_name, o.receiver_phone, o.receiver_address, o.inspect, o.call_before, o.time_slot, o.delivery_note,
       o.cod, o.fee_payer, o.fee, o.surcharge, o.discount, o.weight_g, o.attempts, c.name AS sender_name
     FROM trip_stops s JOIN orders o ON o.id = s.order_id JOIN customers c ON c.id = o.sender_id WHERE s.trip_id IN (${inQ(ids)}) AND s.state <> 'removed' ORDER BY s.seq`,
    ...ids,
  );
  const orderIds = [...new Set(stops.map((s) => s.order_id as string))];
  const parcels = orderIds.length ? ctx.db.all<Row>(`SELECT id, order_id, code, state, trip_id FROM parcels WHERE order_id IN (${inQ(orderIds)}) ORDER BY seq`, ...orderIds) : [];
  const costs = ctx.db.all<Row>(`SELECT c.*, t.code AS trip_code FROM trip_costs c JOIN trips t ON t.id = c.trip_id WHERE c.trip_id IN (${inQ(ids)}) ORDER BY c.created_at`, ...ids);
  const cash = ctx.db.all<Row>(
    `SELECT a.trip_id, COALESCE(SUM(p.amount), 0) AS s FROM order_payments p JOIN attempts a ON a.id = p.attempt_id WHERE a.trip_id IN (${inQ(ids)}) AND p.method = 'cash' GROUP BY a.trip_id`,
    ...ids,
  );
  const names = staffNames(ctx);
  const users = userNames(ctx);
  const now = ctx.now();
  return rows.map((r) => {
    const st = stops.filter((s) => s.trip_id === r.id);
    const live = st.filter((s) => s.state === 'pending' || s.state === 'failed');
    return {
      id: r.id,
      code: r.code,
      day: r.day,
      status: r.status,
      routeId: r.route_id ?? null,
      routeName: r.route_name ?? '',
      driverStaffId: r.driver_staff_id,
      driverName: r.driver_name,
      vehicleId: r.vehicle_id ?? null,
      vehicleName: r.vehicle_name ?? '',
      vehiclePlate: r.vehicle_plate ?? '',
      payloadKg: r.payload_kg ?? 0,
      startAt: r.start_at,
      endAt: r.end_at,
      checkinAt: r.checkin_at ?? null,
      checkoutAt: r.checkout_at ?? null,
      late: r.status === 'planned' && r.start_at < now,
      km: r.km,
      minutes: r.minutes,
      pay: r.pay,
      note: r.note,
      resultNote: r.result_note,
      cancelReason: r.cancel_reason ?? null,
      stops: st.map((s) => ({
        orderId: s.order_id,
        orderCode: s.code,
        orderStatus: s.o_status,
        seq: s.seq,
        state: s.state,
        receiverName: s.receiver_name,
        receiverPhone: s.receiver_phone,
        receiverAddress: s.receiver_address,
        senderName: s.sender_name,
        inspect: s.inspect,
        callBefore: !!s.call_before,
        timeSlot: s.time_slot,
        deliveryNote: s.delivery_note,
        cod: s.cod,
        feePayer: s.fee_payer,
        collect: collectAmount({ cod: s.cod, feePayer: s.fee_payer, fee: s.fee, surcharge: s.surcharge, discount: s.discount }),
        weightG: s.weight_g,
        attempts: s.attempts,
        parcels: parcels.filter((p) => p.order_id === s.order_id).map((p) => ({ id: p.id, code: p.code, loaded: p.trip_id === r.id && p.state === 'on_trip', state: p.state })),
      })),
      costs: costs.filter((c) => c.trip_id === r.id).map((c) => costDto(c, names, users)),
      weightG: live.reduce((a, s) => a + s.weight_g, 0),
      cashCollected: (cash.find((c) => c.trip_id === r.id)?.s as number) ?? 0,
      delivered: st.filter((s) => s.state === 'delivered').length,
      failed: st.filter((s) => s.state === 'failed').length,
    };
  });
}

export function tripDto(ctx: AppContext, id: string): TripDto {
  const r = ctx.db.get<Row>(`${TRIP_SQL} WHERE t.id = ?`, id);
  if (!r) throw notFound('Chuyến');
  return toDtos(ctx, [r])[0]!;
}

function loadTrip(ctx: AppContext, id: string): Row {
  const t = ctx.db.get<Row>('SELECT * FROM trips WHERE id = ?', id);
  if (!t) throw notFound('Chuyến');
  return t;
}

const myStaffId = (ctx: AppContext, actor: Actor) => (ctx.db.get<Row>('SELECT id FROM staff WHERE user_id = ?', actor.userId)?.id as string) ?? null;

/** Tài xế chỉ thao tác chuyến của mình; điều phối làm thay được. */
function assertOnTrip(ctx: AppContext, actor: Actor, t: Row): void {
  if (roleCan(actor.role, 'dispatch.manage')) return;
  if (myStaffId(ctx, actor) !== t.driver_staff_id) throw forbidden('Bạn không phải tài xế của chuyến này');
}

export function getTrip(ctx: AppContext, actor: Actor, id: string): TripDto {
  requirePerm(actor, 'order.view');
  const t = loadTrip(ctx, id);
  if (!roleCan(actor.role, 'dispatch.manage') && !roleCan(actor.role, 'hub.scan')) assertOnTrip(ctx, actor, t);
  return tripDto(ctx, id);
}

// ---------- chống trùng lịch tài xế và xe (BR-31)
const bufferMs = (ctx: AppContext) => getShop(ctx).travelBufferMin * 60_000;

function driverConflict(ctx: AppContext, staffId: string, start: number, end: number, exclude: string | null): Row | undefined {
  const buf = bufferMs(ctx);
  return ctx.db.get<Row>(
    `SELECT id, code, start_at, end_at FROM trips WHERE driver_staff_id = ? AND status IN (${busy}) AND id <> ? AND start_at < ? AND end_at > ? ORDER BY start_at LIMIT 1`,
    staffId,
    exclude ?? '',
    end + buf,
    start - buf,
  );
}
function vehicleConflict(ctx: AppContext, vehicleId: string, start: number, end: number, exclude: string | null): Row | undefined {
  const buf = bufferMs(ctx);
  return ctx.db.get<Row>(
    `SELECT id, code, start_at, end_at FROM trips WHERE vehicle_id = ? AND status IN (${busy}) AND id <> ? AND start_at < ? AND end_at > ? ORDER BY start_at LIMIT 1`,
    vehicleId,
    exclude ?? '',
    end + buf,
    start - buf,
  );
}

function checkWindow(start: number, end: number): void {
  if (end <= start) throw badRequest('Giờ kết thúc phải sau giờ bắt đầu');
  if (end - start > MAX_TRIP_MS) throw badRequest('Một chuyến dài tối đa 14 giờ');
}

type Crew = { routeId: string | null; driverStaffId: string; vehicleId: string | null };
/** BR-30, BR-31: tài xế đang làm và lái được; xe đang dùng; không trùng lịch. Cảnh báo tài xế không quen tuyến. */
function checkCrew(ctx: AppContext, c: Crew, start: number, end: number, exclude: string | null): string[] {
  const warnings: string[] = [];
  const d = ctx.db.get<Row>('SELECT * FROM staff WHERE id = ?', c.driverStaffId);
  if (!d) throw notFound('Tài xế');
  if (!d.active) throw badRequest(`${d.name} đã nghỉ việc`);
  if (!d.is_driver) throw badRequest(`${d.name} không phải tài xế giao hàng`);
  const dc = driverConflict(ctx, c.driverStaffId, start, end, exclude);
  if (dc) throw conflict('SCHEDULE_CONFLICT', `${d.name} đã có chuyến ${dc.code} lúc ${shopDateTime(ctx, dc.start_at as number)}`);
  if (c.routeId) {
    const r = ctx.db.get<Row>('SELECT name, active FROM routes WHERE id = ?', c.routeId);
    if (!r) throw notFound('Tuyến');
    if (!ctx.db.get('SELECT 1 FROM staff_routes WHERE staff_id = ? AND route_id = ?', c.driverStaffId, c.routeId)) warnings.push(`${d.name} chưa quen tuyến ${r.name}`);
  }
  if (c.vehicleId) {
    const v = ctx.db.get<Row>('SELECT * FROM vehicles WHERE id = ?', c.vehicleId);
    if (!v) throw notFound('Xe');
    if (!v.active) throw badRequest(`Xe ${v.name} đã ngưng dùng`);
    const vc = vehicleConflict(ctx, c.vehicleId, start, end, exclude);
    if (vc) throw conflict('VEHICLE_CONFLICT', `Xe ${v.name} đã có chuyến ${vc.code} lúc ${shopDateTime(ctx, vc.start_at as number)}`);
  }
  return warnings;
}

/** Mã chuyến theo ngày của cơ sở: CG-yyMMdd-NN. */
function nextTripCode(ctx: AppContext, day: string): string {
  const prefix = `CG-${day.slice(2, 4)}${day.slice(5, 7)}${day.slice(8, 10)}-`;
  const last = ctx.db.get<Row>('SELECT code FROM trips WHERE code LIKE ? ORDER BY code DESC LIMIT 1', `${prefix}%`)?.code as string | undefined;
  return `${prefix}${String(last ? Number(last.slice(prefix.length)) + 1 : 1).padStart(2, '0')}`;
}

// ---------- xếp chuyến, đổi, hủy (BR-30 → BR-32)
export function createTrip(ctx: AppContext, actor: Actor, i: z.infer<typeof TripInput>): TripResultDto {
  requirePerm(actor, 'dispatch.manage');
  const dup = ctx.db.get<Row>('SELECT id FROM trips WHERE client_key = ?', i.clientKey);
  if (dup) return { trip: tripDto(ctx, dup.id), warnings: [] };
  checkWindow(i.startAt, i.endAt);
  const id = uuidv7();
  let warnings: string[] = [];
  ctx.db.tx(() => {
    warnings = checkCrew(ctx, i, i.startAt, i.endAt, null);
    const now = ctx.now();
    const day = shopDay(ctx, i.startAt);
    ctx.db.run(
      `INSERT INTO trips(id, code, day, route_id, driver_staff_id, vehicle_id, status, start_at, end_at, note, client_key, created_by, created_at, updated_by, updated_at)
       VALUES (?,?,?,?,?,?,'planned',?,?,?,?,?,?,?,?)`,
      id,
      nextTripCode(ctx, day),
      day,
      i.routeId,
      i.driverStaffId,
      i.vehicleId,
      i.startAt,
      i.endAt,
      i.note,
      i.clientKey,
      actor.userId,
      now,
      actor.userId,
      now,
    );
    ctx.audit(actor, 'trip.create', 'trip', id, i);
  });
  ctx.notify('trips');
  return { trip: tripDto(ctx, id), warnings };
}

export function updateTrip(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof TripUpdateInput>): TripResultDto {
  requirePerm(actor, 'dispatch.manage');
  checkWindow(i.startAt, i.endAt);
  let warnings: string[] = [];
  ctx.db.tx(() => {
    const t = loadTrip(ctx, id);
    if (t.status !== 'planned') throw conflict('TRIP_STARTED', 'Chỉ đổi được chuyến chưa xuất phát');
    warnings = checkCrew(ctx, i, i.startAt, i.endAt, id);
    const before = { startAt: t.start_at, endAt: t.end_at, routeId: t.route_id, driverStaffId: t.driver_staff_id, vehicleId: t.vehicle_id };
    ctx.db.run(
      'UPDATE trips SET start_at=?, end_at=?, route_id=?, driver_staff_id=?, vehicle_id=?, note=?, updated_by=?, updated_at=? WHERE id=?',
      i.startAt,
      i.endAt,
      i.routeId,
      i.driverStaffId,
      i.vehicleId,
      i.note,
      actor.userId,
      ctx.now(),
      id,
    );
    // Đổi tài xế: kiện đã quét lên xe chuyển sang người mới giữ
    if (i.driverStaffId !== t.driver_staff_id) ctx.db.run("UPDATE parcels SET holder_staff_id = ? WHERE trip_id = ? AND state = 'on_trip'", i.driverStaffId, id);
    for (const s of ctx.db.all<Row>("SELECT order_id FROM trip_stops WHERE trip_id = ? AND state = 'pending'", id))
      event(ctx, actor, s.order_id, 'trip', null, null, `Đổi chuyến ${t.code} sang ${shopDateTime(ctx, i.startAt)}: ${i.reason}`);
    ctx.audit(actor, 'trip.update', 'trip', id, { reason: i.reason, before, after: i });
  });
  ctx.notify('trips', 'orders');
  return { trip: tripDto(ctx, id), warnings };
}

/** Bỏ một đơn khỏi chuyến chưa xuất phát: kiện đã quét lên xe dỡ về kho. */
function unloadStop(ctx: AppContext, actor: Actor, t: Row, orderId: string, note: string): void {
  const now = ctx.now();
  ctx.db.run("UPDATE trip_stops SET state = 'removed' WHERE trip_id = ? AND order_id = ?", t.id, orderId);
  for (const p of parcelsOf(ctx, orderId).filter((x) => x.trip_id === t.id && x.state === 'on_trip')) {
    ctx.db.run("UPDATE parcels SET state = 'in_hub', trip_id = NULL, holder_staff_id = NULL, updated_at = ? WHERE id = ?", now, p.id);
    scan(ctx, actor, p, 'unload', t.id, t.driver_staff_id, note);
  }
  ctx.db.run('UPDATE orders SET trip_id = NULL WHERE id = ? AND trip_id = ?', orderId, t.id);
  event(ctx, actor, orderId, 'trip', null, null, `Bỏ khỏi chuyến ${t.code}: ${note}`);
}

export function cancelTrip(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof TripCancelInput>): TripDto {
  requirePerm(actor, 'dispatch.manage');
  ctx.db.tx(() => {
    const t = loadTrip(ctx, id);
    if (t.status !== 'planned') throw conflict('TRIP_STARTED', 'Chỉ hủy được chuyến chưa xuất phát');
    const pending = ctx.db.all<Row>("SELECT s.order_id, o.status FROM trip_stops s JOIN orders o ON o.id = s.order_id WHERE s.trip_id = ? AND s.state = 'pending'", id);
    // Đơn nhận bàn giao từ tài xế khác đang ở ngoài đường, không dỡ về kho được
    if (pending.some((s) => s.status === 'out')) throw conflict('HAS_HANDOVER', 'Chuyến có đơn nhận bàn giao đang ngoài đường, chuyển các đơn đó sang chuyến khác trước');
    for (const s of pending) unloadStop(ctx, actor, t, s.order_id, `hủy chuyến: ${i.reason}`);
    ctx.db.run("UPDATE trips SET status = 'cancelled', cancel_reason = ?, updated_by = ?, updated_at = ? WHERE id = ?", i.reason, actor.userId, ctx.now(), id);
    ctx.audit(actor, 'trip.cancel', 'trip', id, { reason: i.reason });
  });
  ctx.notify('trips', 'orders');
  return tripDto(ctx, id);
}

// ---------- đơn trên chuyến (BR-11)
export function addStops(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof StopsAddInput>): TripResultDto {
  requirePerm(actor, 'dispatch.manage');
  const warnings: string[] = [];
  ctx.db.tx(() => {
    const t = loadTrip(ctx, id);
    if (t.status !== 'planned') throw conflict('TRIP_STARTED', 'Chỉ thêm đơn vào chuyến chưa xuất phát');
    let seq = (ctx.db.get<Row>('SELECT COALESCE(MAX(seq), 0) AS m FROM trip_stops WHERE trip_id = ?', id)!.m as number) + 1;
    for (const oid of new Set(i.orderIds)) {
      const o = load(ctx, oid);
      if (!['in_hub', 'sorted'].includes(o.status)) throw conflict('NOT_IN_HUB', `Đơn ${o.code} chưa nhận đủ vào kho hoặc không còn chờ giao`);
      const other = ctx.db.get<Row>(
        "SELECT t.code FROM trip_stops s JOIN trips t ON t.id = s.trip_id WHERE s.order_id = ? AND s.state = 'pending' AND t.status IN ('planned','in_progress') AND t.id <> ?",
        oid,
        id,
      );
      if (other) throw conflict('ON_OTHER_TRIP', `Đơn ${o.code} đã nằm trên chuyến ${other.code}`);
      if (t.route_id && o.route_id !== t.route_id) warnings.push(`Đơn ${o.code} thuộc tuyến khác`);
      if (o.retry_at && o.retry_at > t.end_at) warnings.push(`Đơn ${o.code}: người nhận hẹn giao lại lúc ${shopDateTime(ctx, o.retry_at as number)}`);
      ctx.db.run(
        "INSERT INTO trip_stops(trip_id, order_id, seq, state, added_at) VALUES (?,?,?,'pending',?) ON CONFLICT(trip_id, order_id) DO UPDATE SET state = 'pending', seq = excluded.seq, added_at = excluded.added_at",
        id,
        oid,
        seq++,
        ctx.now(),
      );
      ctx.db.run('UPDATE orders SET trip_id = ? WHERE id = ?', id, oid);
      event(ctx, actor, oid, 'trip', null, null, `Xếp lên chuyến ${t.code} lúc ${shopDateTime(ctx, t.start_at as number)}`);
    }
    if (t.vehicle_id) {
      const v = ctx.db.get<Row>('SELECT name, payload_kg FROM vehicles WHERE id = ?', t.vehicle_id)!;
      const g = ctx.db.get<Row>("SELECT COALESCE(SUM(o.weight_g), 0) AS g FROM trip_stops s JOIN orders o ON o.id = s.order_id WHERE s.trip_id = ? AND s.state = 'pending'", id)!.g as number;
      if (g > (v.payload_kg as number) * 1000) warnings.push(`Hàng trên chuyến khoảng ${Math.round(g / 100) / 10} kg, vượt tải trọng xe ${v.name}`);
    }
  });
  ctx.notify('trips', 'orders');
  return { trip: tripDto(ctx, id), warnings };
}

export function removeStop(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof StopRemoveInput>): TripDto {
  requirePerm(actor, 'dispatch.manage');
  ctx.db.tx(() => {
    const t = loadTrip(ctx, id);
    if (t.status !== 'planned') throw conflict('TRIP_STARTED', 'Chuyến đã xuất phát: báo giao thất bại thay vì bỏ đơn');
    const s = ctx.db.get<Row>("SELECT s.*, o.status FROM trip_stops s JOIN orders o ON o.id = s.order_id WHERE s.trip_id = ? AND s.order_id = ? AND s.state = 'pending'", id, i.orderId);
    if (!s) throw notFound('Đơn trên chuyến');
    if (s.status === 'out') throw conflict('HAS_HANDOVER', 'Đơn nhận bàn giao đang ở ngoài đường, chuyển sang chuyến khác thay vì bỏ');
    unloadStop(ctx, actor, t, i.orderId, i.reason);
  });
  ctx.notify('trips', 'orders');
  return tripDto(ctx, id);
}

/** Quét kiện lên xe trước khi xuất phát (BR-11). Quét lại không ghi trùng. */
export function loadScan(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof LoadScanInput>): TripResultDto {
  requirePerm(actor, 'trip.work');
  const warnings: string[] = [];
  ctx.db.tx(() => {
    const t = loadTrip(ctx, id);
    assertOnTrip(ctx, actor, t);
    if (t.status !== 'planned') throw conflict('TRIP_STARTED', 'Chuyến đã xuất phát');
    const p = findParcel(ctx, i.code);
    const o = load(ctx, p.order_id);
    if (!ctx.db.get("SELECT 1 FROM trip_stops WHERE trip_id = ? AND order_id = ? AND state = 'pending'", id, o.id)) throw conflict('NOT_ON_TRIP', `Đơn ${o.code} chưa xếp lên chuyến này`);
    if (p.state === 'on_trip' && p.trip_id === id) {
      warnings.push(`Kiện ${p.code} đã quét lên xe`);
      return;
    }
    if (p.state !== 'in_hub') throw conflict('WRONG_STATE', `Kiện ${p.code} không ở kho`);
    ctx.db.run("UPDATE parcels SET state = 'on_trip', trip_id = ?, holder_staff_id = ?, updated_at = ? WHERE id = ?", id, t.driver_staff_id, ctx.now(), p.id);
    scan(ctx, actor, p, 'load', id, t.driver_staff_id);
  });
  ctx.notify('trips', 'orders');
  return { trip: tripDto(ctx, id), warnings };
}

// ---------- xuất phát (BR-12)
export function startTrip(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof StartInput>): TripDto {
  requirePerm(actor, 'trip.work');
  ctx.db.tx(() => {
    const t = loadTrip(ctx, id);
    if (t.status === 'in_progress') return;
    if (t.status !== 'planned') throw conflict('TRIP_CLOSED', 'Chuyến đã về hoặc đã hủy');
    assertOnTrip(ctx, actor, t);
    const onRoad = ctx.db.get<Row>("SELECT code FROM trips WHERE driver_staff_id = ? AND status = 'in_progress' AND id <> ?", t.driver_staff_id, id);
    if (onRoad) throw conflict('STILL_ON_ROAD', `Tài xế chưa kết thúc chuyến ${onRoad.code}`);
    if (t.vehicle_id) {
      const car = ctx.db.get<Row>("SELECT code FROM trips WHERE vehicle_id = ? AND status = 'in_progress' AND id <> ?", t.vehicle_id, id);
      if (car) throw conflict('VEHICLE_BUSY', `Xe đang chạy chuyến ${car.code}`);
    }
    const stops = ctx.db.all<Row>("SELECT order_id FROM trip_stops WHERE trip_id = ? AND state = 'pending'", id);
    if (!stops.length) throw conflict('EMPTY_TRIP', 'Chuyến chưa có đơn nào');
    const missing = ctx.db.all<Row>(
      `SELECT p.code FROM parcels p JOIN trip_stops s ON s.order_id = p.order_id WHERE s.trip_id = ? AND s.state = 'pending'
       AND NOT (p.state = 'on_trip' AND p.trip_id = ?) AND p.state <> 'lost' ORDER BY p.code`,
      id,
      id,
    );
    if (missing.length) throw conflict('NOT_LOADED', `Chưa quét lên xe: ${missing.map((m) => m.code).join(', ')}`);
    const now = ctx.now();
    ctx.db.run("UPDATE trips SET status = 'in_progress', checkin_at = ?, updated_by = ?, updated_at = ? WHERE id = ?", now, actor.userId, now, id);
    for (const s of stops) {
      const o = load(ctx, s.order_id);
      ctx.db.run('UPDATE orders SET out_at = COALESCE(out_at, ?), trip_id = ? WHERE id = ?', now, id, o.id);
      if (o.status !== 'out') setStatus(ctx, actor, o, 'out', 'trip', `Xuất phát chuyến ${t.code}${i.note ? `: ${i.note}` : ''}`);
    }
  });
  ctx.notify('trips', 'orders');
  return tripDto(ctx, id);
}

function liveStop(ctx: AppContext, tripId: string, orderId: string): Row {
  const s = ctx.db.get<Row>('SELECT * FROM trip_stops WHERE trip_id = ? AND order_id = ?', tripId, orderId);
  if (!s || s.state === 'removed') throw notFound('Đơn trên chuyến');
  return s;
}

// ---------- giao thành công (BR-13, BR-14)
export function deliver(ctx: AppContext, actor: Actor, tripId: string, orderId: string, i: z.infer<typeof DeliverInput>): TripDto {
  requirePerm(actor, 'trip.work');
  // BR-03: gửi lại cùng khóa (mất mạng rồi bấm lại) trả kết quả cũ
  if (ctx.db.get('SELECT 1 FROM attempts WHERE client_key = ?', i.clientKey)) return tripDto(ctx, tripId);
  ctx.db.tx(() => {
    const t = loadTrip(ctx, tripId);
    assertOnTrip(ctx, actor, t);
    const o = load(ctx, orderId);
    // BR-14: không xác nhận giao trùng
    if (o.status === 'delivered') throw conflict('ALREADY_DELIVERED', `Đơn ${o.code} đã giao thành công lúc ${shopDateTime(ctx, o.delivered_at as number)}`);
    assertFrom(o, i.from);
    if (t.status !== 'in_progress') throw conflict('TRIP_NOT_STARTED', 'Chuyến chưa xuất phát hoặc đã về');
    const s = liveStop(ctx, tripId, orderId);
    if (s.state !== 'pending' || o.status !== 'out') throw conflict('STOP_CLOSED', `Đơn ${o.code} đã có kết quả trên chuyến này`);
    const shop = getShop(ctx);
    if (shop.requireProofPhoto && !i.photo) throw conflict('PROOF_REQUIRED', 'Chụp ảnh bằng chứng giao hàng');
    const due = collectAmount({ cod: o.cod, feePayer: o.fee_payer, fee: o.fee, surcharge: o.surcharge, discount: o.discount });
    if (i.collected !== due) throw badRequest(`Số tiền thu phải đúng ${due.toLocaleString('vi-VN')} đ`);
    const now = ctx.now();
    const day = shopDay(ctx, now);
    const aid = uuidv7();
    const n = (o.attempts as number) + 1;
    const perDrop = ctx.db.get<Row>('SELECT per_drop FROM staff WHERE id = ?', t.driver_staff_id)!.per_drop as number;
    ctx.db.run(
      `INSERT INTO attempts(id, order_id, trip_id, staff_id, n, result, received_by, relation, collected, method, note, drop_pay, day, client_key, created_by, created_at)
       VALUES (?,?,?,?,?,'delivered',?,?,?,?,?,?,?,?,?,?)`,
      aid,
      orderId,
      tripId,
      t.driver_staff_id,
      n,
      i.receivedBy,
      i.relation,
      due,
      due ? i.method : null,
      i.note,
      perDrop,
      day,
      i.clientKey,
      actor.userId,
      now,
    );
    if (i.photo) ctx.db.run('UPDATE attempts SET photo_id = ? WHERE id = ?', savePhoto(ctx, actor, orderId, 'proof', i.photo, `Giao cho ${i.receivedBy}`, aid), aid);
    // Tiền mặt tài xế giữ tới khi đối soát (BR-33); chuyển khoản vào thẳng tài khoản cơ sở
    if (due)
      ctx.db.run(
        "INSERT INTO order_payments(id, order_id, kind, method, amount, day, collector_staff_id, attempt_id, client_key, created_by, created_at) VALUES (?,?,'collect',?,?,?,?,?,?,?,?)",
        uuidv7(),
        orderId,
        i.method,
        due,
        day,
        i.method === 'cash' ? t.driver_staff_id : null,
        aid,
        `${i.clientKey}:pay`,
        actor.userId,
        now,
      );
    for (const p of parcelsOf(ctx, orderId).filter((x) => x.state === 'on_trip')) {
      ctx.db.run("UPDATE parcels SET state = 'delivered', holder_staff_id = NULL, updated_at = ? WHERE id = ?", now, p.id);
      scan(ctx, actor, p, 'deliver', tripId, t.driver_staff_id, i.receivedBy);
    }
    ctx.db.run("UPDATE trip_stops SET state = 'delivered' WHERE trip_id = ? AND order_id = ?", tripId, orderId);
    ctx.db.run('UPDATE orders SET attempts = ?, delivered_at = ?, received_by = ?, retry_at = NULL WHERE id = ?', n, now, i.receivedBy, orderId);
    setStatus(ctx, actor, o, 'delivered', 'attempt', `Giao thành công lần ${n} cho ${i.receivedBy}${i.relation ? ` (${i.relation})` : ''}${due ? `, thu ${due.toLocaleString('vi-VN')} đ` : ''}`, { attemptId: aid });
  });
  ctx.notify('trips', 'orders');
  return tripDto(ctx, tripId);
}

// ---------- giao thất bại (BR-15)
export function fail(ctx: AppContext, actor: Actor, tripId: string, orderId: string, i: z.infer<typeof FailInput>): TripDto {
  requirePerm(actor, 'trip.work');
  if (ctx.db.get('SELECT 1 FROM attempts WHERE client_key = ?', i.clientKey)) return tripDto(ctx, tripId);
  ctx.db.tx(() => {
    const t = loadTrip(ctx, tripId);
    assertOnTrip(ctx, actor, t);
    const o = load(ctx, orderId);
    if (o.status === 'delivered') throw conflict('ALREADY_DELIVERED', `Đơn ${o.code} đã giao thành công`);
    assertFrom(o, i.from);
    if (t.status !== 'in_progress') throw conflict('TRIP_NOT_STARTED', 'Chuyến chưa xuất phát hoặc đã về');
    const s = liveStop(ctx, tripId, orderId);
    if (s.state !== 'pending' || o.status !== 'out') throw conflict('STOP_CLOSED', `Đơn ${o.code} đã có kết quả trên chuyến này`);
    if (i.reason === 'other' && !i.note) throw badRequest('Ghi rõ lý do giao thất bại');
    const n = (o.attempts as number) + 1;
    const max = getShop(ctx).maxAttempts;
    if (i.action === 'retry' && n >= max) throw conflict('MAX_ATTEMPTS', `Đã giao ${n}/${max} lần, phải hoàn hàng cho người gửi`);
    const now = ctx.now();
    const aid = uuidv7();
    ctx.db.run(
      `INSERT INTO attempts(id, order_id, trip_id, staff_id, n, result, reason, action, retry_at, note, day, client_key, created_by, created_at)
       VALUES (?,?,?,?,?,'failed',?,?,?,?,?,?,?,?)`,
      aid,
      orderId,
      tripId,
      t.driver_staff_id,
      n,
      i.reason,
      i.action,
      i.action === 'retry' ? i.retryAt : null,
      i.note,
      shopDay(ctx, now),
      i.clientKey,
      actor.userId,
      now,
    );
    if (i.photo) ctx.db.run('UPDATE attempts SET photo_id = ? WHERE id = ?', savePhoto(ctx, actor, orderId, 'failed', i.photo, FAIL_REASON_LABELS[i.reason], aid), aid);
    ctx.db.run("UPDATE trip_stops SET state = 'failed' WHERE trip_id = ? AND order_id = ?", tripId, orderId);
    ctx.db.run('UPDATE orders SET attempts = ?, retry_at = ? WHERE id = ?', n, i.action === 'retry' ? i.retryAt : null, orderId);
    setStatus(
      ctx,
      actor,
      o,
      'failed',
      'attempt',
      `Giao thất bại lần ${n}: ${FAIL_REASON_LABELS[i.reason]}${i.note ? ` (${i.note})` : ''}; ${i.action === 'retry' ? `hẹn giao lại${i.retryAt ? ` ${shopDateTime(ctx, i.retryAt)}` : ''}` : 'hoàn người gửi'}`,
      { attemptId: aid },
    );
    // Người nhận không nhận vì hàng hỏng: tự mở khiếu nại hàng hỏng chờ xử lý (BR-37)
    if (i.reason === 'damaged') insertClaim(ctx, actor, orderId, { clientKey: `${aid}:damage`, kind: 'damage', parcelId: null, description: `Người nhận từ chối vì hàng hỏng${i.note ? `: ${i.note}` : ''}`, requested: 0 });
  });
  ctx.notify('trips', 'orders');
  return tripDto(ctx, tripId);
}

// ---------- chuyển tài xế có bàn giao (BR-17)
export function handover(ctx: AppContext, actor: Actor, fromTripId: string, i: z.infer<typeof HandoverInput>): { from: TripDto; to: TripDto } {
  requirePerm(actor, 'trip.work');
  if (!ctx.db.get('SELECT 1 FROM handovers WHERE client_key = ?', i.clientKey))
    ctx.db.tx(() => {
      const a = loadTrip(ctx, fromTripId);
      const b = loadTrip(ctx, i.toTripId);
      // Tài xế nhận (hoặc điều phối) xác nhận bằng cách quét mã kiện
      if (!roleCan(actor.role, 'dispatch.manage') && myStaffId(ctx, actor) !== b.driver_staff_id) throw forbidden('Tài xế nhận hàng hoặc điều phối mới xác nhận bàn giao');
      if (a.status !== 'in_progress') throw conflict('TRIP_NOT_STARTED', 'Chuyến giao đi phải đang chạy');
      if (!['planned', 'in_progress'].includes(b.status)) throw conflict('TRIP_CLOSED', 'Chuyến nhận đã về hoặc đã hủy');
      if (a.id === b.id || a.driver_staff_id === b.driver_staff_id) throw badRequest('Chọn chuyến của tài xế khác');
      const expected = new Map<string, Row>();
      for (const oid of new Set(i.orderIds)) {
        const o = load(ctx, oid);
        const s = ctx.db.get<Row>('SELECT state FROM trip_stops WHERE trip_id = ? AND order_id = ?', a.id, oid);
        if (!s || s.state !== 'pending' || o.status !== 'out') throw conflict('STOP_CLOSED', `Đơn ${o.code} không còn chờ giao trên chuyến ${a.code}`);
        for (const p of parcelsOf(ctx, oid).filter((x) => x.state === 'on_trip' && x.trip_id === a.id)) expected.set(p.code.toUpperCase(), p);
      }
      const got = new Set(i.scannedCodes.map((c) => c.trim().toUpperCase()));
      const missing = [...expected.keys()].filter((c) => !got.has(c));
      const extra = [...got].filter((c) => !expected.has(c));
      if (missing.length || extra.length)
        throw conflict('HANDOVER_MISMATCH', `Quét chưa khớp${missing.length ? `, thiếu ${missing.join(', ')}` : ''}${extra.length ? `, thừa ${extra.join(', ')}` : ''}`);
      const now = ctx.now();
      let seq = (ctx.db.get<Row>('SELECT COALESCE(MAX(seq), 0) AS m FROM trip_stops WHERE trip_id = ?', b.id)!.m as number) + 1;
      for (const oid of new Set(i.orderIds)) {
        ctx.db.run("UPDATE trip_stops SET state = 'handed_over' WHERE trip_id = ? AND order_id = ?", a.id, oid);
        ctx.db.run(
          "INSERT INTO trip_stops(trip_id, order_id, seq, state, added_at) VALUES (?,?,?,'pending',?) ON CONFLICT(trip_id, order_id) DO UPDATE SET state = 'pending', seq = excluded.seq",
          b.id,
          oid,
          seq++,
          now,
        );
        ctx.db.run('UPDATE orders SET trip_id = ? WHERE id = ?', b.id, oid);
        event(ctx, actor, oid, 'handover', null, null, `Bàn giao từ chuyến ${a.code} sang chuyến ${b.code}${i.note ? `: ${i.note}` : ''}`);
      }
      for (const p of expected.values()) {
        ctx.db.run('UPDATE parcels SET trip_id = ?, holder_staff_id = ?, updated_at = ? WHERE id = ?', b.id, b.driver_staff_id, now, p.id);
        scan(ctx, actor, p, 'handover', b.id, b.driver_staff_id, `${a.code} → ${b.code}`);
      }
      ctx.db.run(
        'INSERT INTO handovers(id, from_trip_id, to_trip_id, order_ids, parcels, note, client_key, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?)',
        uuidv7(),
        a.id,
        b.id,
        JSON.stringify([...new Set(i.orderIds)]),
        expected.size,
        i.note,
        i.clientKey,
        actor.userId,
        now,
      );
      ctx.audit(actor, 'trip.handover', 'trip', a.id, { to: b.id, orders: i.orderIds });
    });
  ctx.notify('trips', 'orders');
  return { from: tripDto(ctx, fromTripId), to: tripDto(ctx, i.toTripId) };
}

// ---------- kết thúc chuyến (BR-16, BR-34)
export function finishTrip(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof FinishInput>): TripDto {
  requirePerm(actor, 'trip.work');
  ctx.db.tx(() => {
    const t = loadTrip(ctx, id);
    if (t.status === 'done') return;
    if (t.status !== 'in_progress') throw conflict('TRIP_NOT_STARTED', 'Chuyến chưa xuất phát');
    assertOnTrip(ctx, actor, t);
    const open = ctx.db.all<Row>("SELECT o.code FROM trip_stops s JOIN orders o ON o.id = s.order_id WHERE s.trip_id = ? AND s.state = 'pending'", id);
    if (open.length) throw conflict('STOPS_OPEN', `Chưa có kết quả giao: ${open.map((o) => o.code).join(', ')}`);
    const now = ctx.now();
    const day = shopDay(ctx, now);
    assertOpen(ctx, day);
    // Kiện phải mang về kho: của đơn giao thất bại còn trên xe này
    const expected = ctx.db.all<Row>("SELECT * FROM parcels WHERE trip_id = ? AND state = 'on_trip'", id);
    const got = new Set(i.returnedCodes.map((c) => c.trim().toUpperCase()));
    const extra = [...got].filter((c) => !expected.some((p) => p.code.toUpperCase() === c));
    if (extra.length) throw badRequest(`Mã kiện không thuộc chuyến này: ${extra.join(', ')}`);
    const missing = expected.filter((p) => !got.has(p.code.toUpperCase()));
    if (missing.length && !i.shortageReason) throw conflict('COUNT_MISMATCH', `Thiếu kiện mang về: ${missing.map((p) => p.code).join(', ')}. Quét lại hoặc nhập lý do`);
    for (const p of expected) {
      if (missing.includes(p)) {
        ctx.db.run("UPDATE parcels SET state = 'lost', trip_id = NULL, updated_at = ? WHERE id = ?", now, p.id);
        scan(ctx, actor, p, 'lost', id, t.driver_staff_id, i.shortageReason);
      } else {
        ctx.db.run("UPDATE parcels SET state = 'in_hub', trip_id = NULL, holder_staff_id = NULL, updated_at = ? WHERE id = ?", now, p.id);
        scan(ctx, actor, p, 'return_hub', id, t.driver_staff_id);
      }
    }
    // Mỗi đơn thiếu kiện thành một khiếu nại thất lạc chờ xử lý
    for (const oid of new Set(missing.map((p) => p.order_id as string)))
      insertClaim(ctx, actor, oid, {
        clientKey: `${id}:${oid}:short`,
        kind: 'loss',
        parcelId: missing.find((p) => p.order_id === oid)!.id,
        description: `Thiếu kiện khi kết thúc chuyến ${t.code}: ${i.shortageReason}`,
        requested: 0,
      });
    const minutes = laborMinutes(t.checkin_at as number, now);
    const rate = ctx.db.get<Row>('SELECT hourly_rate FROM staff WHERE id = ?', t.driver_staff_id)!.hourly_rate as number;
    ctx.db.run(
      "UPDATE trips SET status = 'done', checkout_at = ?, km = ?, minutes = ?, rate = ?, pay = ?, pay_day = ?, result_note = ?, updated_by = ?, updated_at = ? WHERE id = ?",
      now,
      i.km,
      minutes,
      rate,
      laborPay(minutes, rate),
      day,
      i.note,
      actor.userId,
      now,
      id,
    );
    for (const s of ctx.db.all<Row>("SELECT order_id FROM trip_stops WHERE trip_id = ? AND state = 'failed'", id)) settleBackInHub(ctx, actor, s.order_id);
    ctx.audit(actor, 'trip.finish', 'trip', id, { km: i.km, minutes, missing: missing.map((p) => p.code) });
  });
  ctx.notify('trips', 'orders');
  return tripDto(ctx, id);
}

/** BR-34: sửa giờ công của tài xế trên chuyến đã về, có lý do, không chạm kỳ lương đã chốt. */
export function editLabor(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof LaborEditInput>): TripDto {
  requirePerm(actor, 'dispatch.manage');
  ctx.db.tx(() => {
    const t = loadTrip(ctx, id);
    if (t.status !== 'done') throw badRequest('Chỉ sửa giờ công của chuyến đã về');
    assertOpen(ctx, t.pay_day as string);
    ctx.db.run('UPDATE trips SET minutes = ?, pay = ? WHERE id = ?', i.minutes, laborPay(i.minutes, t.rate as number), id);
    ctx.audit(actor, 'trip.labor', 'trip', id, { before: t.minutes, after: i.minutes, reason: i.reason });
  });
  ctx.notify('trips');
  return tripDto(ctx, id);
}

// ---------- chi phí chuyến (BR-41)
export function addTripCost(ctx: AppContext, actor: Actor, tripId: string, i: z.infer<typeof TripCostInput>): TripDto {
  requirePerm(actor, 'trip.work');
  if (ctx.db.get('SELECT 1 FROM trip_costs WHERE client_key = ?', i.clientKey)) return tripDto(ctx, tripId);
  ctx.db.tx(() => {
    const t = loadTrip(ctx, tripId);
    assertOnTrip(ctx, actor, t);
    if (!['in_progress', 'done'].includes(t.status)) throw badRequest('Chỉ ghi chi phí cho chuyến đang chạy hoặc đã về');
    if (i.kind !== 'fuel' && i.liters) throw badRequest('Chỉ nhiên liệu mới ghi số lít');
    const now = ctx.now();
    const day = shopDay(ctx, now);
    let cashId: string | null = null;
    if (i.paidBy === 'company') {
      requirePerm(actor, 'cash.manage');
      cashId = uuidv7();
      ctx.db.run(
        "INSERT INTO cash_entries(id, day, kind, category, amount, method, note, created_by, created_at) VALUES (?,?,'out',?,?,?,?,?,?)",
        cashId,
        day,
        TRIP_COST_LABELS[i.kind],
        i.amount,
        i.method,
        `${t.code}${i.note ? `: ${i.note}` : ''}`,
        actor.userId,
        now,
      );
    }
    ctx.db.run(
      'INSERT INTO trip_costs(id, trip_id, kind, amount, liters, paid_by, staff_id, day, note, cash_entry_id, client_key, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
      uuidv7(),
      tripId,
      i.kind,
      i.amount,
      i.liters,
      i.paidBy,
      i.paidBy === 'driver' ? t.driver_staff_id : null,
      day,
      i.note,
      cashId,
      i.clientKey,
      actor.userId,
      now,
    );
  });
  ctx.notify('trips');
  return tripDto(ctx, tripId);
}

// ---------- bảng điều phối, gợi ý (BR-30)
/** Chuyến theo ngày của cơ sở; tài xế chỉ thấy chuyến của mình. Đơn chờ xếp chuyến cho điều phối. */
export function board(ctx: AppContext, actor: Actor, q: z.infer<typeof TripsQuery>): TripBoardDto {
  requirePerm(actor, 'order.view');
  const dispatcher = roleCan(actor.role, 'dispatch.manage') || roleCan(actor.role, 'hub.scan');
  if (Date.parse(q.to) - Date.parse(q.from) > 62 * DAY_MS) throw badRequest('Xem tối đa 62 ngày');
  const only = dispatcher ? (q.staff ?? null) : (myStaffId(ctx, actor) ?? '-');
  const rows = ctx.db.all<Row>(`${TRIP_SQL} WHERE t.day >= ? AND t.day <= ? ${only ? 'AND t.driver_staff_id = ?' : ''} ORDER BY t.start_at`, q.from, q.to, ...(only ? [only] : []));
  // Chuyến còn đang chạy từ hôm trước vẫn hiện
  const running = ctx.db.all<Row>(`${TRIP_SQL} WHERE t.status = 'in_progress' AND t.day < ? ${only ? 'AND t.driver_staff_id = ?' : ''}`, q.from, ...(only ? [only] : []));
  const drivers = ctx.db
    .all<Row>(`SELECT id, name FROM staff WHERE active = 1 AND is_driver = 1 ${only ? 'AND id = ?' : ''} ORDER BY sort, name COLLATE NOCASE`, ...(only ? [only] : []))
    .map((s) => ({ id: s.id as string, name: s.name as string, routeIds: ctx.db.all<Row>('SELECT route_id FROM staff_routes WHERE staff_id = ?', s.id).map((r) => r.route_id as string) }));
  const vehicles = ctx.db
    .all<Row>('SELECT id, name, plate, payload_kg FROM vehicles WHERE active = 1 ORDER BY sort, name COLLATE NOCASE')
    .map((v) => ({ id: v.id as string, name: v.name as string, plate: v.plate as string, payloadKg: v.payload_kg as number }));
  const waiting = dispatcher
    ? ctx.db
        .all<Row>(
          `SELECT o.*, c.name AS s_name, c.phone AS s_phone, r.name AS route_name, r.code AS route_code, r.sla_hours,
             (SELECT COUNT(*) FROM parcels p WHERE p.order_id = o.id) AS n_parcels, NULL AS trip_code, NULL AS driver_name
           FROM orders o JOIN customers c ON c.id = o.sender_id LEFT JOIN routes r ON r.id = o.route_id
           WHERE o.status IN ('in_hub','sorted') AND NOT EXISTS (SELECT 1 FROM trip_stops s JOIN trips t ON t.id = s.trip_id WHERE s.order_id = o.id AND s.state = 'pending' AND t.status IN ('planned','in_progress'))
           ORDER BY r.sort, o.express DESC, o.created_at LIMIT 500`,
        )
        .map((r) => listItem(ctx, r))
    : [];
  return { from: q.from, to: q.to, drivers, vehicles, trips: toDtos(ctx, [...running, ...rows]), waiting };
}

export function suggestDrivers(ctx: AppContext, actor: Actor, q: z.infer<typeof SuggestQuery>): DriverSuggestionDto[] {
  requirePerm(actor, 'dispatch.manage');
  checkWindow(q.startAt, q.endAt);
  const day = shopDay(ctx, q.startAt);
  return rankDrivers(
    ctx.db.all<Row>('SELECT id, name FROM staff WHERE active = 1 AND is_driver = 1').map((s) => {
      const c = driverConflict(ctx, s.id, q.startAt, q.endAt, q.excludeTripId ?? null);
      const same = ctx.db.all<Row>("SELECT start_at, end_at FROM trips WHERE driver_staff_id = ? AND status <> 'cancelled' AND day = ?", s.id, day);
      return {
        staffId: s.id,
        name: s.name,
        routeMatch: !q.routeId || !!ctx.db.get('SELECT 1 FROM staff_routes WHERE staff_id = ? AND route_id = ?', s.id, q.routeId),
        free: !c,
        conflict: c ? { tripCode: c.code as string, startAt: c.start_at as number, endAt: c.end_at as number } : null,
        tripsThatDay: same.length,
        minutesThatDay: same.reduce((a, v) => a + Math.round(((v.end_at as number) - (v.start_at as number)) / 60_000), 0),
      };
    }),
  );
}

export function suggestVehicles(ctx: AppContext, actor: Actor, q: z.infer<typeof SuggestQuery>): VehicleSuggestionDto[] {
  requirePerm(actor, 'dispatch.manage');
  checkWindow(q.startAt, q.endAt);
  return rankVehicles(
    ctx.db.all<Row>('SELECT * FROM vehicles WHERE active = 1').map((v) => {
      const c = vehicleConflict(ctx, v.id, q.startAt, q.endAt, q.excludeTripId ?? null);
      return { vehicleId: v.id, name: v.name, plate: v.plate, payloadKg: v.payload_kg, free: !c, conflict: c ? { tripCode: c.code as string, startAt: c.start_at as number, endAt: c.end_at as number } : null };
    }),
  );
}

// ---------- đối soát tài xế (BR-33, BR-41)
export function codStatus(ctx: AppContext, actor: Actor): CodDto {
  requirePerm(actor, 'cod.remit');
  const payments = ctx.db
    .all<Row>(
      `SELECT p.id, p.order_id, o.code, p.collector_staff_id, p.method, p.amount, p.created_at FROM order_payments p JOIN orders o ON o.id = p.order_id
       WHERE p.collector_staff_id IS NOT NULL AND p.remit_id IS NULL ORDER BY p.created_at`,
    )
    .map((p) => ({ id: p.id, orderId: p.order_id, orderCode: p.code, staffId: p.collector_staff_id, method: p.method, amount: p.amount, at: p.created_at }));
  const names = staffNames(ctx);
  const users = userNames(ctx);
  const costs = ctx.db
    .all<Row>("SELECT c.*, t.code AS trip_code FROM trip_costs c JOIN trips t ON t.id = c.trip_id WHERE c.paid_by = 'driver' AND c.remit_id IS NULL ORDER BY c.created_at")
    .map((c) => costDto(c, names, users));
  const by = new Map<string, CodDto['staff'][number]>();
  const row = (staffId: string, at: number) => by.get(staffId) ?? { staffId, name: names.get(staffId) ?? '', amount: 0, count: 0, expense: 0, expenseCount: 0, net: 0, oldestAt: at };
  for (const p of payments) {
    const g = row(p.staffId, p.at);
    g.amount += p.amount;
    g.count += 1;
    g.oldestAt = Math.min(g.oldestAt, p.at);
    by.set(p.staffId, g);
  }
  for (const c of costs) {
    const g = row(c.staffId!, c.at);
    g.expense += c.amount;
    g.expenseCount += 1;
    g.oldestAt = Math.min(g.oldestAt, c.at);
    by.set(c.staffId!, g);
  }
  for (const g of by.values()) g.net = g.amount - g.expense;
  const remits = ctx.db
    .all<Row>('SELECT r.*, u.full_name AS by_name FROM cod_remits r LEFT JOIN users u ON u.id = r.created_by ORDER BY r.created_at DESC LIMIT 50')
    .map((r) => ({ id: r.id, staffId: r.staff_id, name: names.get(r.staff_id) ?? '', cod: r.cod, expense: r.expense, amount: r.amount, day: r.day, by: r.by_name ?? null, at: r.created_at, note: r.note }));
  return { staff: [...by.values()].sort((a, b) => b.net - a.net), payments, costs, remits };
}

/**
 * Đối soát một tài xế: nộp toàn bộ tiền mặt thu hộ đang giữ và được hoàn toàn bộ chi phí chuyến đã ứng.
 * Hai số phải khớp số đang thấy, lệch thì báo tải lại. Thực nộp = thu hộ − chi phí, có thể âm.
 */
export function remit(ctx: AppContext, actor: Actor, i: z.infer<typeof RemitInput>): CodDto {
  requirePerm(actor, 'cod.remit');
  if (ctx.db.get('SELECT 1 FROM cod_remits WHERE client_key = ?', i.clientKey)) return codStatus(ctx, actor);
  ctx.db.tx(() => {
    const held = ctx.db.get<Row>('SELECT COALESCE(SUM(amount), 0) AS s FROM order_payments WHERE collector_staff_id = ? AND remit_id IS NULL', i.staffId)!.s as number;
    const spent = ctx.db.get<Row>("SELECT COALESCE(SUM(amount), 0) AS s FROM trip_costs WHERE staff_id = ? AND paid_by = 'driver' AND remit_id IS NULL", i.staffId)!.s as number;
    if (!held && !spent) throw badRequest('Người này không có khoản nào cần đối soát');
    if (held !== i.cod || spent !== i.expense) throw conflict('STALE', `Đang giữ ${held.toLocaleString('vi-VN')} đ thu hộ, ứng ${spent.toLocaleString('vi-VN')} đ chi phí; tải lại để xem`);
    const day = shopDay(ctx);
    assertOpen(ctx, day);
    const id = uuidv7();
    ctx.db.run(
      'INSERT INTO cod_remits(id, staff_id, cod, expense, amount, day, note, client_key, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
      id,
      i.staffId,
      held,
      spent,
      held - spent,
      day,
      i.note,
      i.clientKey,
      actor.userId,
      ctx.now(),
    );
    ctx.db.run('UPDATE order_payments SET remit_id = ? WHERE collector_staff_id = ? AND remit_id IS NULL', id, i.staffId);
    ctx.db.run("UPDATE trip_costs SET remit_id = ? WHERE staff_id = ? AND paid_by = 'driver' AND remit_id IS NULL", id, i.staffId);
    ctx.audit(actor, 'cod.remit', 'staff', i.staffId, { cod: held, expense: spent, net: held - spent });
  });
  ctx.notify('orders', 'trips');
  return codStatus(ctx, actor);
}
