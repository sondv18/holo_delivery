// SPDX-License-Identifier: GPL-3.0-or-later
// Test nghiệp vụ giao hàng theo mã quy tắc trong docs/02-dac-ta.md.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DAY, HOUR, key, makeWorld, newOrder, runningTrip, sortedOrder, type World } from './helpers-dl.ts';

let w: World;
beforeEach(async () => {
  w = await makeWorld();
});
afterEach(async () => {
  await w.t.app.close();
});

const codes = (o: { parcelList: { code: string }[] }) => o.parcelList.map((p) => p.code);
const order = (id: string) => w.owner.ok('GET', `/orders/${id}`);

describe('nhận đơn, kho, phí', () => {
  it('BR-01 BR-02 BR-03 BR-08: mã đơn, mã kiện, phí theo trọng lượng tính cước, gửi lại không tạo trùng, cảnh báo nghi trùng', async () => {
    const body = {
      clientKey: key(),
      senderName: 'Shop Thử',
      senderPhone: '0900000001',
      receiverName: 'Người nhận',
      receiverPhone: '0900000101',
      receiverAddress: '1 Phố Thử',
      routeId: w.route.noi,
      parcels: [{ weightG: 2500, lengthCm: 40, widthCm: 30, heightCm: 30 }, { weightG: 1200 }],
      cod: 300000,
    };
    const a = await w.disp.ok('POST', '/orders', body);
    expect(a.order.code).toBe('GH-261215-001');
    expect(codes(a.order)).toEqual(['GH-261215-001-1', 'GH-261215-001-2']);
    // 6 kg quy đổi + 1,2 kg = 7,2 kg → vượt 5,2 kg làm tròn 6 kg: 25 000 + 6 × 5 000; phí thu hộ tối thiểu 5 000
    expect(a.order.chargeG).toBe(7200);
    expect(a.order.shipping).toBe(55000);
    expect(a.order.codFee).toBe(5000);
    expect(a.order.feeTotal).toBe(60000);
    expect(a.order.status).toBe('new');
    expect(a.warnings).toEqual([]);
    const again = await w.disp.ok('POST', '/orders', body);
    expect(again.order.id).toBe(a.order.id);
    const b = await w.disp.ok('POST', '/orders', { ...body, clientKey: key() });
    expect(b.order.code).toBe('GH-261215-002');
    expect(b.warnings.join(' ')).toContain('GH-261215-001');
    // người gửi trùng số điện thoại gắn vào khách cũ
    expect(b.order.senderId).toBe(a.order.senderId);
    // tài xế không nhận đơn
    expect((await w.driverAn.req('POST', '/orders', { ...body, clientKey: key() })).statusCode).toBe(403);
  });

  it('BR-09 BR-10: quét nhận vào kho, cân lại tính lại phí, quét lại không ghi trùng, phân tuyến tính lại phí', async () => {
    const { order: o } = await newOrder(w, { parcels: [{ weightG: 1000 }, { weightG: 500 }] });
    expect(o.feeTotal).toBe(25000);
    const [p1, p2] = codes(o);
    const r1 = await w.hub.ok('POST', '/hub/scan', { action: 'receive', code: p1, weightG: 3000 });
    expect(r1).toMatchObject({ repeat: false, done: 1, total: 2, status: 'new' });
    expect((await order(o.id)).feeTotal).toBe(35000);
    expect((await w.hub.ok('POST', '/hub/scan', { action: 'receive', code: p1 })).repeat).toBe(true);
    const r2 = await w.hub.ok('POST', '/hub/scan', { action: 'receive', code: p2.toLowerCase() });
    expect(r2.status).toBe('in_hub');
    await w.hub.ok('POST', '/hub/sort', { orderIds: [o.id], routeId: w.route.ngoai });
    const after = await order(o.id);
    expect(after.status).toBe('sorted');
    // ngoại thành: 35 000 + 2 kg vượt × 7 000
    expect(after.feeTotal).toBe(49000);
    expect(after.events.some((e: { note: string }) => e.note.includes('Cân lại'))).toBe(true);
    expect((await w.hub.req('POST', '/hub/scan', { action: 'receive', code: 'KHONG-CO' })).statusCode).toBe(404);
  });

  it('BR-19 BR-20 BR-21: hủy chỉ khi chưa lên xe, sửa đơn có lý do, phụ phí / giảm phí cần quyền giá', async () => {
    const o = await sortedOrder(w, { cod: 100000 });
    const edit = await w.disp.ok('PUT', `/orders/${o.id}`, {
      from: 'sorted',
      receiverName: 'Người nhận mới',
      receiverPhone: '0900000102',
      receiverAddress: '2 Phố Thử',
      routeId: w.route.noi,
      cod: 150000,
      feePayer: 'sender',
      reason: 'người gửi đổi',
    });
    expect(edit.receiverName).toBe('Người nhận mới');
    expect(edit.cod).toBe(150000);
    expect((await w.disp.req('POST', `/orders/${o.id}/fee`, { surcharge: 10000, discount: 0, reason: 'hàng cồng kềnh' })).statusCode).toBe(403);
    expect((await w.owner.ok('POST', `/orders/${o.id}/fee`, { surcharge: 10000, discount: 5000, reason: 'hàng cồng kềnh' })).feeTotal).toBe(35000);
    expect((await w.owner.req('POST', `/orders/${o.id}/cancel`, { from: 'new', reason: 'x' })).statusCode).toBe(409);
    expect((await w.disp.req('POST', `/orders/${o.id}/cancel`, { from: 'sorted', reason: 'x' })).statusCode).toBe(403);
    const x = await w.owner.ok('POST', `/orders/${o.id}/cancel`, { from: 'sorted', reason: 'người gửi không gửi nữa' });
    expect(x.status).toBe('cancelled');
    // đơn đã lên xe thì không hủy được
    const p = await sortedOrder(w);
    await runningTrip(w, [p.id]);
    expect((await w.owner.req('POST', `/orders/${p.id}/cancel`, { from: 'out', reason: 'x' })).statusCode).toBe(409);
  });
});

describe('chuyến giao', () => {
  it('BR-11 BR-12: chỉ xếp đơn đã ở kho, một đơn một chuyến, phải quét đủ kiện mới xuất phát', async () => {
    const { order: chua } = await newOrder(w);
    const o = await sortedOrder(w, { parcels: [{ weightG: 1000 }, { weightG: 2000 }] });
    const t = await w.disp.ok('POST', '/trips', { clientKey: key(), startAt: w.clock.now + HOUR, endAt: w.clock.now + 4 * HOUR, driverStaffId: w.staff.An, vehicleId: w.vehicle.may });
    const id = t.trip.id;
    expect(t.trip.code).toBe('CG-261215-01');
    expect((await w.disp.req('POST', `/trips/${id}/stops`, { orderIds: [chua.id] })).json().code).toBe('NOT_IN_HUB');
    await w.disp.ok('POST', `/trips/${id}/stops`, { orderIds: [o.id] });
    const t2 = await w.disp.ok('POST', '/trips', { clientKey: key(), startAt: w.clock.now + HOUR, endAt: w.clock.now + 4 * HOUR, driverStaffId: w.staff.Cuong });
    expect((await w.disp.req('POST', `/trips/${t2.trip.id}/stops`, { orderIds: [o.id] })).json().code).toBe('ON_OTHER_TRIP');
    // tài xế khác không thao tác trên chuyến của An
    expect((await w.driverBinh.req('POST', `/trips/${id}/load`, { code: codes(o)[0] })).statusCode).toBe(403);
    await w.driverAn.ok('POST', `/trips/${id}/load`, { code: codes(o)[0] });
    const start = await w.driverAn.req('POST', `/trips/${id}/start`, {});
    expect(start.statusCode).toBe(409);
    expect(start.json().code).toBe('NOT_LOADED');
    await w.driverAn.ok('POST', `/trips/${id}/load`, { code: codes(o)[1] });
    const trip = await w.driverAn.ok('POST', `/trips/${id}/start`, {});
    expect(trip.status).toBe('in_progress');
    expect((await order(o.id)).status).toBe('out');
  });

  it('BR-31: một tài xế, một xe không chạy hai chuyến chồng giờ (tính cả thời gian quay xe)', async () => {
    const s = w.clock.now + HOUR;
    await w.disp.ok('POST', '/trips', { clientKey: key(), startAt: s, endAt: s + 2 * HOUR, driverStaffId: w.staff.An, vehicleId: w.vehicle.may });
    const a = await w.disp.req('POST', '/trips', { clientKey: key(), startAt: s + 2 * HOUR + 10 * 60_000, endAt: s + 3 * HOUR, driverStaffId: w.staff.An });
    expect(a.json().code).toBe('SCHEDULE_CONFLICT');
    const b = await w.disp.req('POST', '/trips', { clientKey: key(), startAt: s + HOUR, endAt: s + 3 * HOUR, driverStaffId: w.staff.Cuong, vehicleId: w.vehicle.may });
    expect(b.json().code).toBe('VEHICLE_CONFLICT');
    await w.disp.ok('POST', '/trips', { clientKey: key(), startAt: s + 3 * HOUR, endAt: s + 4 * HOUR, driverStaffId: w.staff.An });
    const sug = await w.disp.ok('GET', `/trips/suggest?startAt=${s}&endAt=${s + HOUR}&routeId=${w.route.noi}`);
    expect(sug[0].name).toBe('Cường');
  });

  it('BR-13 BR-14: giao thành công thu đúng tiền, ảnh bằng chứng khi bắt buộc, không xác nhận giao trùng', async () => {
    const o = await sortedOrder(w, { cod: 200000, feePayer: 'receiver' });
    const id = await runningTrip(w, [o.id]);
    const base = { clientKey: key(), from: 'out', receivedBy: 'Chị Lan', collected: 200000 };
    expect((await w.driverAn.req('POST', `/trips/${id}/stops/${o.id}/deliver`, base)).statusCode).toBe(422);
    await w.owner.ok('PUT', '/shop', { name: 'Giao Hàng Thử', timezone: 'Asia/Ho_Chi_Minh', requireProofPhoto: true });
    const ok = { ...base, collected: 230000 };
    expect((await w.driverAn.req('POST', `/trips/${id}/stops/${o.id}/deliver`, ok)).json().code).toBe('PROOF_REQUIRED');
    const photo = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const t = await w.driverAn.ok('POST', `/trips/${id}/stops/${o.id}/deliver`, { ...ok, photo });
    expect(t.cashCollected).toBe(230000);
    // gửi lại cùng khóa: trả kết quả cũ
    expect((await w.driverAn.req('POST', `/trips/${id}/stops/${o.id}/deliver`, { ...ok, photo })).statusCode).toBe(200);
    const dup = await w.driverAn.req('POST', `/trips/${id}/stops/${o.id}/deliver`, { ...ok, photo, clientKey: key() });
    expect(dup.statusCode).toBe(409);
    expect(dup.json().code).toBe('ALREADY_DELIVERED');
    const d = await order(o.id);
    expect(d.status).toBe('delivered');
    expect(d.receivedBy).toBe('Chị Lan');
    expect(d.photos.filter((p: { kind: string }) => p.kind === 'proof')).toHaveLength(1);
    expect(d.attemptList).toHaveLength(1);
  });

  it('BR-15 BR-16: thất bại có lý do, kết thúc chuyến quét kiện mang về, đơn hẹn lại về kho chờ giao; quá số lần thì phải hoàn', async () => {
    const o = await sortedOrder(w, { parcels: [{ weightG: 1000 }, { weightG: 1000 }] });
    const id = await runningTrip(w, [o.id]);
    expect((await w.driverAn.req('POST', `/trips/${id}/stops/${o.id}/fail`, { clientKey: key(), from: 'out', reason: 'other', action: 'retry' })).statusCode).toBe(422);
    expect((await w.driverAn.req('POST', `/trips/${id}/finish`, {})).json().code).toBe('STOPS_OPEN');
    await w.driverAn.ok('POST', `/trips/${id}/stops/${o.id}/fail`, { clientKey: key(), from: 'out', reason: 'absent', action: 'retry', retryAt: w.clock.now + 20 * HOUR });
    expect((await order(o.id)).status).toBe('failed');
    const [p1, p2] = codes(o);
    expect((await w.driverAn.req('POST', `/trips/${id}/finish`, { returnedCodes: [p1] })).json().code).toBe('COUNT_MISMATCH');
    w.clock.now += 2 * HOUR;
    const t = await w.driverAn.ok('POST', `/trips/${id}/finish`, { km: 30, returnedCodes: [p1, p2] });
    expect(t.status).toBe('done');
    expect(t.minutes).toBeGreaterThanOrEqual(120);
    expect(t.pay).toBe(Math.round((t.minutes * 30000) / 60));
    const back = await order(o.id);
    expect(back.status).toBe('sorted');
    expect(back.retryAt).not.toBeNull();
    // cơ sở chỉ cho 1 lần giao: lần sau hẹn lại bị chặn, phải hoàn
    await w.owner.ok('PUT', '/shop', { name: 'Giao Hàng Thử', timezone: 'Asia/Ho_Chi_Minh', maxAttempts: 2 });
    const id2 = await runningTrip(w, [o.id], 'An', w.clock.now + HOUR);
    const r = await w.driverAn.req('POST', `/trips/${id2}/stops/${o.id}/fail`, { clientKey: key(), from: 'out', reason: 'unreachable', action: 'retry' });
    expect(r.json().code).toBe('MAX_ATTEMPTS');
  });

  it('BR-16 BR-37: thiếu kiện khi về mở khiếu nại thất lạc; chấp nhận bồi thường trong mức trần, trừ tiền công người chịu trách nhiệm', async () => {
    const o = await sortedOrder(w, { declaredValue: 400000 });
    const id = await runningTrip(w, [o.id]);
    await w.driverAn.ok('POST', `/trips/${id}/stops/${o.id}/fail`, { clientKey: key(), from: 'out', reason: 'refused', action: 'return' });
    await w.driverAn.ok('POST', `/trips/${id}/finish`, { returnedCodes: [], shortageReason: 'rơi mất trên đường' });
    const claims = await w.owner.ok('GET', '/claims?state=open');
    expect(claims).toHaveLength(1);
    expect(claims[0].kind).toBe('loss');
    // BR-37 mức trần = giá trị hàng khai của đơn, trả kèm khiếu nại
    expect(claims[0]).toMatchObject({ declaredValue: 400000, cap: 400000 });
    const k = claims[0].id;
    expect((await w.owner.req('POST', `/claims/${k}/decide`, { from: 'open', decision: 'accepted', amount: 500000, reason: 'x' })).statusCode).toBe(422);
    expect((await w.disp.req('POST', `/claims/${k}/decide`, { from: 'open', decision: 'accepted', amount: 400000, reason: 'x' })).statusCode).toBe(403);
    await w.owner.ok('POST', `/claims/${k}/decide`, { from: 'open', decision: 'accepted', amount: 400000, responsibleStaffId: w.staff.An, deductAmount: 100000, reason: 'tài xế làm mất' });
    expect((await order(o.id)).status).toBe('lost');
    const p = await w.owner.ok('GET', `/payroll?from=${DAY}&to=${DAY}`);
    expect(p.rows.find((r: { staffId: string }) => r.staffId === w.staff.An).penalty).toBe(100000);
    expect((await w.owner.req('POST', `/claims/${k}/decide`, { from: 'open', decision: 'rejected', reason: 'x' })).statusCode).toBe(409);
  });

  it('BR-37: đơn không khai giá trị thì mức trần bồi thường theo Cài đặt', async () => {
    const o = await sortedOrder(w);
    await w.disp.ok('POST', `/orders/${o.id}/claims`, { clientKey: key(), kind: 'damage', description: 'móp hộp', requested: 2_000_000 });
    const [k] = await w.owner.ok('GET', '/claims?state=open');
    expect(k).toMatchObject({ declaredValue: 0, cap: 1_000_000 });
    expect((await w.owner.req('POST', `/claims/${k.id}/decide`, { from: 'open', decision: 'accepted', amount: 1_000_001, reason: 'x' })).statusCode).toBe(422);
    await w.owner.ok('PUT', '/shop', { name: 'Giao Hàng Thử', timezone: 'Asia/Ho_Chi_Minh', maxCompensation: 300000 });
    expect((await w.owner.ok('GET', '/claims?state=open'))[0].cap).toBe(300000);
    expect((await w.owner.ok('POST', `/claims/${k.id}/decide`, { from: 'open', decision: 'accepted', amount: 300000, reason: 'hỏng' })).amount).toBe(300000);
  });

  it('BR-17: bàn giao sang tài xế khác phải quét khớp từng kiện', async () => {
    const o = await sortedOrder(w, { parcels: [{ weightG: 500 }, { weightG: 500 }] });
    const a = await runningTrip(w, [o.id]);
    const b = (await w.disp.ok('POST', '/trips', { clientKey: key(), startAt: w.clock.now + HOUR, endAt: w.clock.now + 5 * HOUR, driverStaffId: w.staff.Binh, vehicleId: w.vehicle.van })).trip.id;
    const [p1, p2] = codes(o);
    const bad = await w.driverBinh.req('POST', `/trips/${a}/handover`, { clientKey: key(), toTripId: b, orderIds: [o.id], scannedCodes: [p1] });
    expect(bad.json().code).toBe('HANDOVER_MISMATCH');
    // tài xế giao đi không tự xác nhận thay người nhận
    expect((await w.driverAn.req('POST', `/trips/${a}/handover`, { clientKey: key(), toTripId: b, orderIds: [o.id], scannedCodes: [p1, p2] })).statusCode).toBe(403);
    const r = await w.driverBinh.ok('POST', `/trips/${a}/handover`, { clientKey: key(), toTripId: b, orderIds: [o.id], scannedCodes: [p1, p2] });
    expect(r.to.stops[0].orderId).toBe(o.id);
    await w.driverAn.ok('POST', `/trips/${a}/finish`, {});
    await w.driverBinh.ok('POST', `/trips/${b}/start`, {});
    await w.driverBinh.ok('POST', `/trips/${b}/stops/${o.id}/deliver`, { clientKey: key(), from: 'out', receivedBy: 'Anh Tư', collected: 0 });
    const d = await order(o.id);
    expect(d.status).toBe('delivered');
    expect(d.scans.some((s: { kind: string }) => s.kind === 'handover')).toBe(true);
  });

  it('BR-18: hoàn hàng tính phí hoàn, trả lại người gửi khi kiện đã về kho', async () => {
    const o = await sortedOrder(w, { cod: 100000 });
    const id = await runningTrip(w, [o.id]);
    await w.driverAn.ok('POST', `/trips/${id}/stops/${o.id}/fail`, { clientKey: key(), from: 'out', reason: 'refused', action: 'return' });
    expect((await w.disp.req('POST', `/orders/${o.id}/return-sender`, { clientKey: key(), from: 'failed', receivedBy: 'Shop' })).statusCode).toBe(409);
    await w.driverAn.ok('POST', `/trips/${id}/finish`, { returnedCodes: codes(o) });
    expect((await order(o.id)).status).toBe('returning');
    const r = await w.disp.ok('POST', `/orders/${o.id}/return-sender`, { clientKey: key(), from: 'returning', receivedBy: 'Shop Thử' });
    expect(r.status).toBe('returned');
    // phí 30 000 (có thu hộ), hoàn 50 % làm tròn lên nghìn
    expect(r.returnFee).toBe(15000);
    expect(r.settleAmount).toBe(-45000);
    // đơn đi giao rồi phải hoàn vẫn tính vào mẫu số của Thành công lần đầu
    const ok = await sortedOrder(w);
    const id2 = await runningTrip(w, [ok.id]);
    await w.driverAn.ok('POST', `/trips/${id2}/stops/${ok.id}/deliver`, { clientKey: key(), from: 'out', receivedBy: 'A', collected: 0 });
    expect(await w.owner.ok('GET', `/reports?from=${DAY}&to=${DAY}`)).toMatchObject({ delivered: 1, returned: 1, firstAttemptRate: 50 });
  });
});

describe('tiền: đối soát tài xế, người gửi, tiền công, báo cáo', () => {
  it('BR-33 BR-35: tài xế nộp tiền thu hộ; đơn chờ đối soát tới khi tiền về; chuyển trả người gửi khớp từng đồng', async () => {
    const o1 = await sortedOrder(w, { cod: 300000 });
    const o2 = await sortedOrder(w, { cod: 0, phone: '0900000001' });
    const id = await runningTrip(w, [o1.id, o2.id]);
    await w.driverAn.ok('POST', `/trips/${id}/stops/${o1.id}/deliver`, { clientKey: key(), from: 'out', receivedBy: 'A', collected: 300000 });
    await w.driverAn.ok('POST', `/trips/${id}/stops/${o2.id}/deliver`, { clientKey: key(), from: 'out', receivedBy: 'B', collected: 0 });
    await w.driverAn.ok('POST', `/trips/${id}/costs`, { clientKey: key(), kind: 'fuel', amount: 50000, liters: 2 });
    await w.driverAn.ok('POST', `/trips/${id}/finish`, { km: 20 });

    let p = await w.owner.ok('GET', '/payouts');
    expect(p.senders).toHaveLength(1);
    expect(p.senders[0].waiting.map((x: { why: string }) => x.why)).toEqual(['cod_held']);
    // đơn 2 không thu hộ: người gửi nợ phí 25 000
    expect(p.senders[0].total).toBe(-25000);

    const cod = await w.disp.ok('GET', '/cod');
    expect(cod.staff[0]).toMatchObject({ amount: 300000, expense: 50000, net: 250000 });
    expect((await w.disp.req('POST', '/cod/remit', { clientKey: key(), staffId: w.staff.An, cod: 200000, expense: 50000 })).json().code).toBe('STALE');
    await w.disp.ok('POST', '/cod/remit', { clientKey: key(), staffId: w.staff.An, cod: 300000, expense: 50000 });

    p = await w.owner.ok('GET', '/payouts');
    const s = p.senders[0];
    // BR-35 tài khoản người gửi: dữ liệu cũ một chuỗi vẫn tách được trường để sinh VietQR
    expect(s.bankInfo).toBeNull();
    await w.owner.ok('PUT', `/customers/${s.customerId}`, { name: 'Shop Thử', phone: '0900000001', bankName: 'Vietcombank · 0123 456 789 · nguyen van a' });
    let bq = (await w.owner.ok('GET', '/payouts')).senders[0];
    expect(bq.bankInfo).toEqual({ bin: '970436', bankName: 'Vietcombank', accountNo: '0123456789', accountName: 'NGUYEN VAN A' });
    expect(bq.bank).toBe('Vietcombank · 0123456789 · NGUYEN VAN A');
    expect((await w.owner.req('PUT', `/customers/${s.customerId}`, { name: 'Shop Thử', phone: '0900000001', bankBin: '12' })).statusCode).toBe(422);
    await w.owner.ok('PUT', `/customers/${s.customerId}`, { name: 'Shop Thử', phone: '0900000001', bankBin: '970422', bankAccountNo: '0011 2233', bankAccountName: 'TRAN B' });
    const cu = await w.owner.ok('GET', `/customers/${s.customerId}`);
    expect(cu).toMatchObject({ bankBin: '970422', bankName: 'MB Bank', bankAccountNo: '00112233', bank: { bin: '970422', bankName: 'MB Bank', accountNo: '00112233', accountName: 'TRAN B' } });
    bq = (await w.owner.ok('GET', '/payouts')).senders[0];
    expect(bq.bankInfo.bin).toBe('970422');
    expect(s.waiting).toEqual([]);
    // 300 000 − 30 000 phí + (−25 000)
    expect(s.total).toBe(245000);
    expect((await w.disp.req('GET', '/payouts')).statusCode).toBe(403);
    const ids = s.lines.map((l: { orderId: string }) => l.orderId);
    expect((await w.owner.req('POST', '/payouts', { clientKey: key(), customerId: s.customerId, orderIds: ids, amount: 240000 })).json().code).toBe('STALE');
    const k = key();
    const done = await w.owner.ok('POST', '/payouts', { clientKey: k, customerId: s.customerId, orderIds: ids, amount: 245000 });
    expect(done.code).toBe('DS-261215-01');
    expect(done.lines).toHaveLength(2);
    expect((await w.owner.ok('POST', '/payouts', { clientKey: k, customerId: s.customerId, orderIds: ids, amount: 245000 })).id).toBe(done.id);
    expect((await w.owner.ok('GET', '/payouts')).senders).toHaveLength(0);
    expect((await order(o1.id)).payoutId).toBe(done.id);
    const cash = await w.owner.ok('GET', `/cash?day=${DAY}`);
    expect(cash.entries.some((e: { category: string; amount: number }) => e.category === 'Chuyển trả người gửi' && e.amount === 245000)).toBe(true);
    const c = await w.owner.ok('GET', `/customers/${s.customerId}`);
    expect(c).toMatchObject({ delivered: 2, unsettled: 0, paidOut: 245000 });
  });

  it('TC-01 TC-02 TC-06 BR-25 BR-36: tiền công theo đơn và giờ chạy, kỳ đã chốt khóa sửa, báo cáo tỷ lệ và lãi tuyến', async () => {
    const o1 = await sortedOrder(w);
    const o2 = await sortedOrder(w);
    const id = await runningTrip(w, [o1.id, o2.id]);
    await w.driverAn.ok('POST', `/trips/${id}/stops/${o1.id}/deliver`, { clientKey: key(), from: 'out', receivedBy: 'A', collected: 0 });
    await w.driverAn.ok('POST', `/trips/${id}/stops/${o2.id}/fail`, { clientKey: key(), from: 'out', reason: 'absent', action: 'retry' });
    w.clock.now += HOUR;
    await w.driverAn.ok('POST', `/trips/${id}/finish`, { returnedCodes: codes(o2) });
    const pay = await w.owner.ok('GET', `/payroll?from=${DAY}&to=${DAY}`);
    const an = pay.rows.find((r: { staffId: string }) => r.staffId === w.staff.An);
    expect(an).toMatchObject({ trips: 1, drops: 1, dropPay: 5000 });
    expect(an.hourlyPay).toBe(Math.round((an.laborMinutes * 30000) / 60));
    expect(an.net).toBe(an.dropPay + an.hourlyPay);
    // tài xế chỉ xem phần của mình
    const mine = await w.driverAn.ok('GET', `/payroll?from=${DAY}&to=${DAY}`);
    expect(mine.rows.map((r: { staffId: string }) => r.staffId)).toEqual([w.staff.An]);

    const r = await w.owner.ok('GET', `/reports?from=${DAY}&to=${DAY}`);
    expect(r).toMatchObject({ received: 2, delivered: 1, failedAttempts: 1, successRate: 100, feeRevenue: 25000 });
    expect(r.failReasons).toEqual([{ reason: 'absent', count: 1 }]);
    const nt = r.byRoute.find((x: { routeId: string }) => x.routeId === w.route.noi);
    expect(nt.profit).toBe(25000 - nt.driverCost - nt.tripCosts);
    expect(r.byDriver[0]).toMatchObject({ name: 'An', delivered: 1, failed: 1, successRate: 50 });
    for (const u of [`/reports/export?from=${DAY}&to=${DAY}`, `/payroll/export?from=${DAY}&to=${DAY}`, '/orders/export?filter=all'])
      expect((await w.owner.req('GET', u)).statusCode).toBe(200);

    await w.owner.ok('POST', '/payroll/periods', { from: DAY, to: DAY });
    expect((await w.owner.req('POST', `/trips/${id}/labor`, { minutes: 30, reason: 'sửa' })).statusCode).toBe(409);
    expect((await w.disp.req('GET', `/reports?from=${DAY}&to=${DAY}`)).statusCode).toBe(403);
  });

  it('danh sách lọc, tìm kiếm theo mã và số điện thoại, đếm trạng thái', async () => {
    const a = await sortedOrder(w, { receiverPhone: '0911222333' });
    await newOrder(w);
    const counts = await w.disp.ok('GET', '/orders/counts');
    expect(counts).toMatchObject({ new: 1, sorted: 1 });
    expect((await w.disp.ok('GET', '/orders?q=222333&filter=all')).map((o: { id: string }) => o.id)).toEqual([a.id]);
    expect((await w.disp.ok('GET', `/orders?q=${a.code}&filter=all`))[0].id).toBe(a.id);
    expect(await w.disp.ok('GET', '/orders?filter=hub')).toHaveLength(1);
    // tài xế chỉ thấy đơn trên chuyến của mình
    expect(await w.driverAn.ok('GET', '/orders?filter=all')).toHaveLength(0);
    await runningTrip(w, [a.id]);
    expect(await w.driverAn.ok('GET', '/orders?filter=all')).toHaveLength(1);
  });
});
