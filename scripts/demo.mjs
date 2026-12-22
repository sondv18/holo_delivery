// SPDX-License-Identifier: GPL-3.0-or-later
// Tạo dữ liệu mẫu cho máy thử (KHÔNG dùng cho cơ sở thật): tài khoản theo vai trò, 3 tuyến, 3 tài xế, 3 xe, người gửi,
// vận đơn ở đủ trạng thái (chờ nhận hàng, trong kho, đã phân tuyến, đang giao, giao thành công, giao thất bại hẹn lại, đang hoàn,
// đã trả người gửi, hủy), bàn giao giữa hai tài xế, chi phí chuyến, đối soát tài xế, đối soát người gửi, khiếu nại.
// Tên người, địa chỉ, số điện thoại, biển số xe đều là giả. Máy chủ phải đang chạy và chưa thiết lập lần đầu.
//   node scripts/demo.mjs http://127.0.0.1:48360 <file-ghi-tai-khoan>
// Mật khẩu sinh ngẫu nhiên, chỉ ghi vào file chỉ định (không in ra màn hình); DL_DEMO_OWNER_PASSWORD đặt sẵn mật khẩu chủ cơ sở khi thử.
import fs from 'node:fs';
import { randomBytes, randomUUID } from 'node:crypto';

const [base = 'http://127.0.0.1:48360', outFile] = process.argv.slice(2);
if (!outFile) {
  console.error('Cách dùng: node scripts/demo.mjs <địa chỉ máy chủ> <file ghi tài khoản>');
  process.exit(1);
}
const pw = () => randomBytes(9).toString('base64url');

class Client {
  cookie = '';
  csrf = '';
  async login(username, password) {
    const r = await fetch(`${base}/api/v1/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username, password }) });
    if (!r.ok) throw new Error(`login ${username}: ${r.status} ${await r.text()}`);
    this.cookie = (r.headers.get('set-cookie') ?? '').split(';')[0];
    this.csrf = (await r.json()).csrfToken;
    return this;
  }
  async ok(method, url, body) {
    const r = await fetch(`${base}/api/v1${url}`, {
      method,
      headers: { cookie: this.cookie, 'x-csrf-token': this.csrf, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!r.ok) throw new Error(`${method} ${url} → ${r.status} ${await r.text()}`);
    return r.json();
  }
}

const st = await (await fetch(`${base}/api/v1/setup/status`)).json();
if (st.setup) {
  console.error('Máy chủ đã thiết lập rồi; dữ liệu mẫu chỉ chạy trên thư mục dữ liệu trống.');
  process.exit(1);
}
const acc = { owner: process.env.DL_DEMO_OWNER_PASSWORD || pw(), quanly: pw(), dieuphoi: pw(), taixe_an: pw(), taixe_binh: pw(), taixe_cuong: pw(), kho: pw() };
const r = await fetch(`${base}/api/v1/setup`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ fullName: 'Chủ cơ sở', username: 'owner', password: acc.owner }) });
if (!r.ok) throw new Error(`setup ${r.status} ${await r.text()}`);
fs.writeFileSync(outFile, `Tài khoản dữ liệu mẫu HOLO Delivery (${base}) - chỉ dùng thử\n` + Object.entries(acc).map(([u, p]) => `${u}\t${p}`).join('\n') + '\n');

const owner = await new Client().login('owner', acc.owner);
await owner.ok('PUT', '/shop', {
  name: 'Giao Hàng Mẫu 68',
  address: '68 Đường Mẫu, Phường Thử, Hà Nội',
  phone: '0900 000 068',
  timezone: 'Asia/Ho_Chi_Minh',
  travelBufferMin: 15,
  tripMinutes: 240,
  baseWeightG: 2000,
  volumetricDivisor: 6000,
  codFeePermille: 5,
  codFeeMin: 5000,
  expressFee: 15000,
  returnFeePercent: 50,
  maxAttempts: 3,
  maxCompensation: 1000000,
  vehicleHoursPerDay: 10,
  intakeTerms: 'Không nhận hàng cấm, tiền mặt, giấy tờ có giá. Hàng không khai giá trị bồi thường tối đa theo quy định của cơ sở. Đơn giao không thành sau 3 lần sẽ hoàn về người gửi và tính phí hoàn.',
});

const users = {};
for (const [u, fullName, role] of [
  ['quanly', 'Trần Quản Lý', 'manager'],
  ['dieuphoi', 'Lê Điều Phối', 'dispatcher'],
  ['taixe_an', 'Nguyễn Văn An', 'driver'],
  ['taixe_binh', 'Phạm Văn Bình', 'driver'],
  ['taixe_cuong', 'Đỗ Văn Cường', 'driver'],
  ['kho', 'Võ Nhân Viên Kho', 'hub'],
])
  users[u] = (await owner.ok('POST', '/users', { username: u, fullName, role, password: acc[u] })).id;

const route = {
  noi: (await owner.ok('POST', '/routes', { name: 'Nội thành', code: 'NT', baseFee: 25000, extraPerKg: 5000, slaHours: 24 })).id,
  ngoai: (await owner.ok('POST', '/routes', { name: 'Ngoại thành', code: 'NGT', baseFee: 35000, extraPerKg: 7000, slaHours: 48 })).id,
  tinh: (await owner.ok('POST', '/routes', { name: 'Liên tỉnh gần', code: 'LT', baseFee: 45000, extraPerKg: 9000, slaHours: 72 })).id,
};
const S = (name, phone, userId, routeIds, perDrop, hourlyRate) => owner.ok('POST', '/staff', { name, phone, userId, isDriver: true, routeIds, perDrop, hourlyRate }).then((x) => x.id);
const staff = {
  an: await S('An', '0900000001', users.taixe_an, [route.noi], 5000, 30000),
  binh: await S('Bình', '0900000002', users.taixe_binh, [route.ngoai, route.noi], 6000, 30000),
  cuong: await S('Cường', '0900000003', users.taixe_cuong, [route.tinh], 8000, 35000),
};
await owner.ok('POST', '/staff', { name: 'Điều Phối', userId: users.dieuphoi, isDriver: false });

// Xe mẫu: biển số giả, không phải biển số thật
const car = {
  may1: (await owner.ok('POST', '/vehicles', { name: 'Xe máy thùng 1', kind: 'motorbike', plate: 'MẪU-01', payloadKg: 100, fuelPer100km: 3 })).id,
  may2: (await owner.ok('POST', '/vehicles', { name: 'Xe máy thùng 2', kind: 'motorbike', plate: 'MẪU-02', payloadKg: 100, fuelPer100km: 3 })).id,
  van: (await owner.ok('POST', '/vehicles', { name: 'Xe van', kind: 'van', plate: 'MẪU-03', payloadKg: 700, fuelPer100km: 9 })).id,
};

const disp = await new Client().login('dieuphoi', acc.dieuphoi);
const kho = await new Client().login('kho', acc.kho);
const drv = {
  an: await new Client().login('taixe_an', acc.taixe_an),
  binh: await new Client().login('taixe_binh', acc.taixe_binh),
  cuong: await new Client().login('taixe_cuong', acc.taixe_cuong),
};
const MIN = 60_000;
const H = 60 * MIN;
const now = Date.now();

// Người gửi mẫu: tên shop giả, số điện thoại giả
const SENDERS = [
  ['Shop Quần Áo Mẫu', '0911000001', 'Kho Mẫu A, Phường Thử'],
  ['Lò Bánh Mẫu', '0911000002', 'Số 2 Ngõ Mẫu'],
  ['Cửa Hàng Đồ Gia Dụng Mẫu', '0911000003', 'Số 3 Phố Thử'],
  ['Chị Hoa (khách lẻ)', '0911000004', ''],
];
const RECEIVERS = [
  ['Anh Minh', '0922000001', '12 Ngõ Thử 1, Phường A'],
  ['Chị Lan', '0922000002', '5 Phố Mẫu 2, Phường B'],
  ['Anh Tuấn', '0922000003', '30 Đường Thử 3, Phường C'],
  ['Chị Mai', '0922000004', '8 Ngách Mẫu 4, Phường D'],
  ['Cô Hạnh', '0922000005', '21 Phố Thử 5, Phường E'],
  ['Anh Đức', '0922000006', 'Thôn Mẫu, Xã Thử'],
  ['Chị Thảo', '0922000007', '15 Đường Mẫu 7, Thị trấn Thử'],
  ['Anh Quân', '0922000008', '40 Phố Thử 8, Phường G'],
];
let ri = 0;
const order = async (si, routeId, { cod = 0, feePayer = 'sender', parcels = [{ weightG: 1000 }], receivedNow = true, express = false, declaredValue = 0, content = 'Quần áo', note = '' } = {}) => {
  const [senderName, senderPhone, senderAddress] = SENDERS[si];
  const [receiverName, receiverPhone, receiverAddress] = RECEIVERS[ri++ % RECEIVERS.length];
  const res = await disp.ok('POST', '/orders', {
    clientKey: randomUUID(),
    senderName,
    senderPhone,
    senderAddress,
    receiverName,
    receiverPhone,
    receiverAddress,
    routeId,
    parcels,
    content,
    cod,
    feePayer,
    express,
    declaredValue,
    receivedNow,
    deliveryNote: note,
    callBefore: true,
    feePaidMethod: feePayer === 'sender' && si === 3 ? 'cash' : null,
  });
  return res.order;
};
const get = (o) => owner.ok('GET', `/orders/${o.id}`);
const sort = (orders, routeId) => kho.ok('POST', '/hub/sort', { orderIds: orders.map((o) => o.id), routeId });
const trip = async (who, vehicleId, startAt, orders) => {
  const t = (await disp.ok('POST', '/trips', { clientKey: randomUUID(), startAt, endAt: startAt + 4 * H, driverStaffId: staff[who], vehicleId })).trip;
  if (orders.length) await disp.ok('POST', `/trips/${t.id}/stops`, { orderIds: orders.map((o) => o.id) });
  return t.id;
};
const loadStart = async (who, id) => {
  const t = await drv[who].ok('GET', `/trips/${id}`);
  for (const s of t.stops) for (const p of s.parcels) await drv[who].ok('POST', `/trips/${id}/load`, { code: p.code });
  await drv[who].ok('POST', `/trips/${id}/start`, {});
};
const deliver = async (who, id, o, receivedBy) => {
  const d = await get(o);
  await drv[who].ok('POST', `/trips/${id}/stops/${o.id}/deliver`, { clientKey: randomUUID(), from: 'out', receivedBy, collected: d.collect, method: 'cash' });
};
const fail = (who, id, o, reason, action, note = '') =>
  drv[who].ok('POST', `/trips/${id}/stops/${o.id}/fail`, { clientKey: randomUUID(), from: 'out', reason, action, note, retryAt: action === 'retry' ? now + 20 * H : undefined });
const parcelCodes = async (o) => (await get(o)).parcelList.map((p) => p.code);

// 1) Chuyến sáng của An (nội thành) đã về: 3 giao thành công, 1 hẹn lại, 1 người nhận từ chối → hoàn
const a1 = await order(0, route.noi, { cod: 350000 });
const a2 = await order(0, route.noi, { cod: 520000, parcels: [{ weightG: 1500 }, { weightG: 800 }] });
const a3 = await order(1, route.noi, { cod: 0, content: 'Bánh kem', note: 'Hàng dễ vỡ, giữ thẳng', feePayer: 'receiver' });
const a4 = await order(2, route.noi, { cod: 1250000, parcels: [{ weightG: 4200, lengthCm: 50, widthCm: 40, heightCm: 30 }], content: 'Nồi chiên', declaredValue: 1500000 });
const a5 = await order(0, route.noi, { cod: 280000 });
await sort([a1, a2, a3, a4, a5], route.noi);
const t1 = await trip('an', car.may1, now - 5 * H, [a1, a2, a3, a4, a5]);
await loadStart('an', t1);
await deliver('an', t1, a1, 'Anh Minh');
await deliver('an', t1, a2, 'Chị Lan');
await deliver('an', t1, a3, 'Anh Tuấn');
await fail('an', t1, a4, 'absent', 'retry');
await fail('an', t1, a5, 'refused', 'return', 'Người nhận đổi ý không mua nữa');
await drv.an.ok('POST', `/trips/${t1}/costs`, { clientKey: randomUUID(), kind: 'fuel', amount: 60000, liters: 3 });
await drv.an.ok('POST', `/trips/${t1}/finish`, { km: 42, returnedCodes: [...(await parcelCodes(a4)), ...(await parcelCodes(a5))] });

// 2) Đối soát tiền mặt của An, trả hàng hoàn, chuyển trả cho Lò Bánh
const cod = await disp.ok('GET', '/cod');
const anCod = cod.staff.find((x) => x.staffId === staff.an);
if (anCod) await disp.ok('POST', '/cod/remit', { clientKey: randomUUID(), staffId: staff.an, cod: anCod.amount, expense: anCod.expense });
await disp.ok('POST', `/orders/${a5.id}/return-sender`, { clientKey: randomUUID(), from: 'returning', receivedBy: 'Shop Quần Áo Mẫu' });
const pay = await owner.ok('GET', '/payouts');
const bakery = pay.senders.find((x) => x.name === 'Lò Bánh Mẫu');
if (bakery && bakery.lines.length)
  await owner.ok('POST', '/payouts', { clientKey: randomUUID(), customerId: bakery.customerId, orderIds: bakery.lines.map((l) => l.orderId), amount: bakery.total, method: 'transfer', note: 'Chuyển khoản' });

// 3) Chuyến của Bình (ngoại thành) đang chạy, có bàn giao một đơn sang Cường
const b1 = await order(2, route.ngoai, { cod: 890000, parcels: [{ weightG: 6500 }], content: 'Máy xay sinh tố' });
const b2 = await order(0, route.ngoai, { cod: 410000, express: true });
const b3 = await order(3, route.ngoai, { cod: 0, content: 'Tài liệu', parcels: [{ weightG: 300 }] });
await sort([b1, b2, b3], route.ngoai);
const t2 = await trip('binh', car.van, now - 2 * H, [b1, b2, b3]);
await loadStart('binh', t2);
await deliver('binh', t2, b2, 'Cô Hạnh');
const t3 = await trip('cuong', car.may2, now - H, []);
await drv.cuong.ok('POST', `/trips/${t3}/handover`, { clientKey: randomUUID(), toTripId: t3, orderIds: [b3.id], scannedCodes: await parcelCodes(b3) }).catch(async () => {
  // Tài xế nhận bàn giao quét kiện; nếu chuyến nhận chưa chạy thì điều phối ghi bàn giao
  await disp.ok('POST', `/trips/${t2}/handover`, { clientKey: randomUUID(), toTripId: t3, orderIds: [b3.id], scannedCodes: await parcelCodes(b3) });
});

// 4) Chuyến chiều của An chưa xuất phát, có đơn hẹn lại buổi sáng
const c1 = await order(1, route.noi, { cod: 0, content: 'Bánh quy', parcels: [{ weightG: 2500 }], feePayer: 'receiver' });
await sort([c1], route.noi);
await trip('an', car.may1, now + 2 * H, [c1, a4]);

// 5) Đơn liên tỉnh mất kiện, khiếu nại đã mở; đơn ở kho chưa phân tuyến; đơn chờ nhận hàng; đơn đã hủy
const d1 = await order(2, route.tinh, { cod: 640000, parcels: [{ weightG: 3000 }, { weightG: 2000 }], content: 'Bộ nồi', declaredValue: 700000 });
await sort([d1], route.tinh);
const t4 = await trip('cuong', car.may2, now - 10 * H, [d1]);
await loadStart('cuong', t4);
await fail('cuong', t4, d1, 'unreachable', 'retry');
const [p1] = await parcelCodes(d1);
await drv.cuong.ok('POST', `/trips/${t4}/finish`, { km: 85, returnedCodes: [p1], shortageReason: 'Rơi một kiện trên đường, đang tìm' }).catch(() => {});
await order(0, route.noi, { cod: 199000 });
await order(2, route.ngoai, { cod: 760000, parcels: [{ weightG: 5200 }] });
await order(3, route.noi, { cod: 0, receivedNow: false, content: 'Giỏ quà' });
await order(0, route.noi, { cod: 320000, receivedNow: false });
const x = await order(1, route.noi, { cod: 0, receivedNow: false });
await owner.ok('POST', `/orders/${x.id}/cancel`, { from: 'new', reason: 'Người gửi không gửi nữa' });

// 6) Thu chi khác trong ngày
await owner.ok('POST', '/cash', { kind: 'out', category: 'Thuê kho', amount: 3000000, method: 'transfer', note: 'Tiền thuê kho tháng này' }).catch(() => {});

console.log('Đã tạo dữ liệu mẫu. Tài khoản ghi trong', outFile);
