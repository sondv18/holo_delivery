// SPDX-License-Identifier: GPL-3.0-or-later
// Tuyến giao và bảng phí, nhân viên (tài xế, tuyến quen, giờ công, tiền mỗi đơn), xe.
import type { z } from 'zod';
import type { RouteDto, RouteInput, StaffDto, StaffInput, VehicleDto, VehicleInput } from '@delivery/shared';
import type { Actor, AppContext } from '../core/context.ts';
import type { Row } from '../db/database.ts';
import { badRequest, notFound } from '../core/errors.ts';
import { uuidv7 } from '../core/ids.ts';
import { requirePerm } from './perm.ts';
import { shopDay } from './shop.ts';
import { setSalary } from './payroll.ts';

// ---------- tuyến (BR-04, BR-08)
export function routeDto(r: Row): RouteDto {
  return { id: r.id, name: r.name, code: r.code, note: r.note, baseFee: r.base_fee, extraPerKg: r.extra_per_kg, slaHours: r.sla_hours, sort: r.sort, active: !!r.active };
}

/** Ai đăng nhập cũng xem được (để nhập đơn, phân tuyến); chỉ người có quyền mới sửa. */
export function listRoutes(ctx: AppContext): RouteDto[] {
  return ctx.db.all<Row>('SELECT * FROM routes ORDER BY active DESC, sort, name COLLATE NOCASE').map(routeDto);
}

export function saveRoute(ctx: AppContext, actor: Actor, id: string | null, i: z.infer<typeof RouteInput>): RouteDto {
  requirePerm(actor, 'catalog.manage');
  if (ctx.db.get('SELECT 1 FROM routes WHERE name = ? COLLATE NOCASE AND id <> ?', i.name, id ?? '')) throw badRequest(`Tuyến ${i.name} đã có`);
  if (i.code && ctx.db.get('SELECT 1 FROM routes WHERE code = ? COLLATE NOCASE AND id <> ?', i.code, id ?? '')) throw badRequest(`Mã tuyến ${i.code} đã có`);
  const now = ctx.now();
  const rid = id ?? uuidv7();
  ctx.db.tx(() => {
    if (id) {
      const cur = ctx.db.get<Row>('SELECT * FROM routes WHERE id = ?', id);
      if (!cur) throw notFound('Tuyến');
      ctx.db.run(
        'UPDATE routes SET name=?, code=?, note=?, base_fee=?, extra_per_kg=?, sla_hours=?, sort=?, active=?, updated_at=? WHERE id=?',
        i.name,
        i.code,
        i.note,
        i.baseFee,
        i.extraPerKg,
        i.slaHours,
        i.sort,
        i.active,
        now,
        id,
      );
      if (cur.base_fee !== i.baseFee || cur.extra_per_kg !== i.extraPerKg) ctx.audit(actor, 'route.fee', 'route', id, { before: [cur.base_fee, cur.extra_per_kg], after: [i.baseFee, i.extraPerKg] });
    } else
      ctx.db.run(
        'INSERT INTO routes(id, name, code, note, base_fee, extra_per_kg, sla_hours, sort, active, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
        rid,
        i.name,
        i.code,
        i.note,
        i.baseFee,
        i.extraPerKg,
        i.slaHours,
        i.sort,
        i.active,
        now,
        now,
      );
    ctx.audit(actor, id ? 'route.update' : 'route.create', 'route', rid, i);
  });
  ctx.notify('catalog');
  return routeDto(ctx.db.get<Row>('SELECT * FROM routes WHERE id = ?', rid)!);
}

// ---------- nhân viên
export function staffDto(ctx: AppContext, r: Row): StaffDto {
  return {
    id: r.id,
    name: r.name,
    phone: r.phone,
    userId: r.user_id,
    sort: r.sort,
    active: !!r.active,
    isDriver: !!r.is_driver,
    hourlyRate: r.hourly_rate,
    perDrop: r.per_drop,
    routeIds: ctx.db.all<Row>('SELECT route_id FROM staff_routes WHERE staff_id = ?', r.id).map((x) => x.route_id as string),
  };
}

export function listStaff(ctx: AppContext): StaffDto[] {
  return ctx.db.all<Row>('SELECT * FROM staff ORDER BY active DESC, sort, name COLLATE NOCASE').map((r) => staffDto(ctx, r));
}

export function saveStaff(ctx: AppContext, actor: Actor, id: string | null, i: z.infer<typeof StaffInput>): StaffDto {
  requirePerm(actor, 'catalog.manage');
  if (i.userId) {
    if (!ctx.db.get('SELECT 1 FROM users WHERE id = ?', i.userId)) throw badRequest('Tài khoản không tồn tại');
    if (ctx.db.get('SELECT 1 FROM staff WHERE user_id = ? AND id <> ?', i.userId, id ?? '')) throw badRequest('Tài khoản này đã gắn với nhân viên khác');
  }
  for (const r of i.routeIds) if (!ctx.db.get('SELECT 1 FROM routes WHERE id = ?', r)) throw notFound('Tuyến');
  const now = ctx.now();
  const sid = id ?? uuidv7();
  ctx.db.tx(() => {
    if (id) {
      const cur = ctx.db.get<Row>('SELECT * FROM staff WHERE id = ?', id);
      if (!cur) throw notFound('Nhân viên');
      if (!i.active && cur.active && ctx.db.get("SELECT 1 FROM trips WHERE driver_staff_id = ? AND status IN ('planned','in_progress')", id))
        throw badRequest('Nhân viên còn chuyến đã xếp, đổi tài xế cho các chuyến đó trước khi cho nghỉ');
      ctx.db.run(
        'UPDATE staff SET name=?, phone=?, user_id=?, sort=?, active=?, is_driver=?, hourly_rate=?, per_drop=?, updated_at=? WHERE id=?',
        i.name,
        i.phone,
        i.userId,
        i.sort,
        i.active,
        i.isDriver,
        i.hourlyRate,
        i.perDrop,
        now,
        id,
      );
      if (i.hourlyRate !== cur.hourly_rate || i.perDrop !== cur.per_drop)
        ctx.audit(actor, 'staff.rates', 'staff', id, { before: { hourly: cur.hourly_rate, perDrop: cur.per_drop }, after: { hourly: i.hourlyRate, perDrop: i.perDrop } });
      // Cho nghỉ việc: thôi tính lương cứng từ hôm nay
      if (!i.active && cur.active) setSalary(ctx, actor, id, shopDay(ctx), 0);
    } else {
      ctx.db.run(
        'INSERT INTO staff(id, name, phone, user_id, sort, active, is_driver, hourly_rate, per_drop, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
        sid,
        i.name,
        i.phone,
        i.userId,
        i.sort,
        i.active,
        i.isDriver,
        i.hourlyRate,
        i.perDrop,
        now,
        now,
      );
    }
    ctx.db.run('DELETE FROM staff_routes WHERE staff_id = ?', sid);
    for (const r of new Set(i.routeIds)) ctx.db.run('INSERT INTO staff_routes(staff_id, route_id) VALUES (?,?)', sid, r);
    ctx.audit(actor, id ? 'staff.update' : 'staff.create', 'staff', sid, i);
  });
  ctx.notify('catalog');
  return staffDto(ctx, ctx.db.get<Row>('SELECT * FROM staff WHERE id = ?', sid)!);
}

// ---------- xe (BR-30, BR-36)
export function vehicleDto(r: Row): VehicleDto {
  return { id: r.id, name: r.name, kind: r.kind, plate: r.plate, payloadKg: r.payload_kg, fuelPer100km: r.fuel_per_100km, note: r.note, sort: r.sort, active: !!r.active };
}

export function listVehicles(ctx: AppContext): VehicleDto[] {
  return ctx.db.all<Row>('SELECT * FROM vehicles ORDER BY active DESC, sort, name COLLATE NOCASE').map(vehicleDto);
}

export function saveVehicle(ctx: AppContext, actor: Actor, id: string | null, i: z.infer<typeof VehicleInput>): VehicleDto {
  requirePerm(actor, 'catalog.manage');
  if (i.plate && ctx.db.get('SELECT 1 FROM vehicles WHERE plate = ? COLLATE NOCASE AND id <> ?', i.plate, id ?? '')) throw badRequest(`Biển số ${i.plate} đã có`);
  const now = ctx.now();
  const vid = id ?? uuidv7();
  ctx.db.tx(() => {
    if (id) {
      const cur = ctx.db.get<Row>('SELECT * FROM vehicles WHERE id = ?', id);
      if (!cur) throw notFound('Xe');
      // Ngưng dùng xe còn chuyến đã xếp thì phải đổi xe cho các chuyến đó trước
      if (!i.active && cur.active && ctx.db.get("SELECT 1 FROM trips WHERE vehicle_id = ? AND status IN ('planned','in_progress')", id))
        throw badRequest('Xe còn chuyến đã xếp, đổi xe cho các chuyến đó trước khi ngưng');
      ctx.db.run(
        'UPDATE vehicles SET name=?, kind=?, plate=?, payload_kg=?, fuel_per_100km=?, note=?, sort=?, active=?, updated_at=? WHERE id=?',
        i.name,
        i.kind,
        i.plate,
        i.payloadKg,
        i.fuelPer100km,
        i.note,
        i.sort,
        i.active,
        now,
        id,
      );
    } else
      ctx.db.run(
        'INSERT INTO vehicles(id, name, kind, plate, payload_kg, fuel_per_100km, note, sort, active, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
        vid,
        i.name,
        i.kind,
        i.plate,
        i.payloadKg,
        i.fuelPer100km,
        i.note,
        i.sort,
        i.active,
        now,
        now,
      );
    ctx.audit(actor, id ? 'vehicle.update' : 'vehicle.create', 'vehicle', vid, i);
  });
  ctx.notify('catalog', 'trips');
  return vehicleDto(ctx.db.get<Row>('SELECT * FROM vehicles WHERE id = ?', vid)!);
}
