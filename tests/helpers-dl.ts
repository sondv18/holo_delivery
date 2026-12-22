// SPDX-License-Identifier: GPL-3.0-or-later
// Dữ liệu dựng sẵn cho test nghiệp vụ giao hàng: cơ sở, tài khoản theo vai trò, hai tuyến, ba tài xế, hai xe,
// và các hàm tắt để nhận đơn, nhận kho, xếp chuyến, xuất phát.
import { randomUUID } from 'node:crypto';
import { Client, makeApp, setupOwner, type TestApp } from './helpers.ts';

export const DAY = '2026-12-15';
export const HOUR = 3_600_000;
export const MIN = 60_000;
export const DAY_MS = 86_400_000;
/** 09:00 ngày 15/12/2026 giờ Việt Nam. */
export const T0 = Date.UTC(2026, 11, 15, 2, 0, 0);
export const key = () => randomUUID();

export interface World {
  t: TestApp;
  owner: Client;
  disp: Client;
  driverAn: Client;
  driverBinh: Client;
  hub: Client;
  staff: Record<'An' | 'Binh' | 'Cuong', string>;
  route: Record<'noi' | 'ngoai', string>;
  vehicle: Record<'may' | 'van', string>;
  clock: { now: number };
}

export async function makeWorld(): Promise<World> {
  const clock = { now: T0 };
  const t = await makeApp();
  (t.ctx.opts as { now?: () => number }).now = () => clock.now++;
  const owner = await setupOwner(t.app);
  await owner.ok('PUT', '/shop', { name: 'Giao Hàng Thử', timezone: 'Asia/Ho_Chi_Minh', travelBufferMin: 30, returnFeePercent: 50, maxAttempts: 3, maxCompensation: 1_000_000 });
  const users: Record<string, string> = {};
  for (const [u, role] of [
    ['dieuphoi', 'dispatcher'],
    ['taixean', 'driver'],
    ['taixebinh', 'driver'],
    ['kho', 'hub'],
  ] as const)
    users[u] = (await owner.ok('POST', '/users', { username: u, fullName: u, role, password: 'matkhau123' })).id;
  const route = {
    noi: (await owner.ok('POST', '/routes', { name: 'Nội thành', code: 'NT', baseFee: 25000, extraPerKg: 5000, slaHours: 24 })).id,
    ngoai: (await owner.ok('POST', '/routes', { name: 'Ngoại thành', code: 'NGT', baseFee: 35000, extraPerKg: 7000, slaHours: 48 })).id,
  };
  const staff = {
    An: (await owner.ok('POST', '/staff', { name: 'An', userId: users.taixean, isDriver: true, routeIds: [route.noi], hourlyRate: 30000, perDrop: 5000 })).id,
    Binh: (await owner.ok('POST', '/staff', { name: 'Bình', userId: users.taixebinh, isDriver: true, routeIds: [route.ngoai], hourlyRate: 30000, perDrop: 6000 })).id,
    Cuong: (await owner.ok('POST', '/staff', { name: 'Cường', isDriver: true, routeIds: [route.noi], perDrop: 5000 })).id,
  };
  const vehicle = {
    may: (await owner.ok('POST', '/vehicles', { name: 'Xe máy thùng', kind: 'motorbike', plate: 'TEST-01', payloadKg: 100, fuelPer100km: 3 })).id,
    van: (await owner.ok('POST', '/vehicles', { name: 'Xe van', kind: 'van', plate: 'TEST-02', payloadKg: 700, fuelPer100km: 9 })).id,
  };
  const login = async (u: string) => {
    const c = new Client(t.app);
    await c.login(u, 'matkhau123');
    return c;
  };
  return { t, owner, disp: await login('dieuphoi'), driverAn: await login('taixean'), driverBinh: await login('taixebinh'), hub: await login('kho'), staff, route, vehicle, clock };
}

export interface OrderOpts {
  sender?: string;
  phone?: string;
  cod?: number;
  feePayer?: 'sender' | 'receiver';
  parcels?: { weightG: number; lengthCm?: number; widthCm?: number; heightCm?: number }[];
  route?: string;
  receivedNow?: boolean;
  declaredValue?: number;
  receiverPhone?: string;
  feePaidMethod?: 'cash' | 'transfer';
}

/** Nhận một đơn (mặc định 1 kiện 1 kg, tuyến nội thành, người gửi Shop Thử). */
export async function newOrder(w: World, o: OrderOpts = {}, by: Client = w.disp) {
  return by.ok('POST', '/orders', {
    clientKey: key(),
    senderName: o.sender ?? 'Shop Thử',
    senderPhone: o.phone ?? '0900000001',
    receiverName: 'Người nhận thử',
    receiverPhone: o.receiverPhone ?? '0900000101',
    receiverAddress: '1 Phố Thử, Quận Thử',
    routeId: o.route ?? w.route.noi,
    parcels: o.parcels ?? [{ weightG: 1000 }],
    cod: o.cod ?? 0,
    feePayer: o.feePayer ?? 'sender',
    receivedNow: o.receivedNow ?? false,
    declaredValue: o.declaredValue ?? 0,
    feePaidMethod: o.feePaidMethod ?? null,
  });
}

/** Đơn đã ở kho và đã phân tuyến. */
export async function sortedOrder(w: World, o: OrderOpts = {}) {
  const r = await newOrder(w, { ...o, receivedNow: true });
  await w.hub.ok('POST', '/hub/sort', { orderIds: [r.order.id], routeId: o.route ?? w.route.noi });
  return r.order;
}

/** Chuyến của tài xế, xếp sẵn các đơn, quét đủ kiện lên xe và xuất phát. */
export async function runningTrip(w: World, orderIds: string[], driver: 'An' | 'Binh' = 'An', startAt = w.clock.now + HOUR) {
  const tr = await w.disp.ok('POST', '/trips', { clientKey: key(), startAt, endAt: startAt + 4 * HOUR, driverStaffId: w.staff[driver], vehicleId: driver === 'An' ? w.vehicle.may : w.vehicle.van });
  const id = tr.trip.id as string;
  await w.disp.ok('POST', `/trips/${id}/stops`, { orderIds });
  const c = driver === 'An' ? w.driverAn : w.driverBinh;
  const trip = await c.ok('GET', `/trips/${id}`);
  for (const s of trip.stops) for (const p of s.parcels) await c.ok('POST', `/trips/${id}/load`, { code: p.code });
  await c.ok('POST', `/trips/${id}/start`, {});
  return id;
}
