// SPDX-License-Identifier: GPL-3.0-or-later
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client, makeApp, setupOwner, type TestApp } from './helpers.ts';

describe('API', () => {
  let t: TestApp;
  let owner: Client;

  beforeAll(async () => {
    t = await makeApp();
    owner = await setupOwner(t.app);
  });
  afterAll(async () => {
    await t.app.close();
  });

  it('khởi tạo một lần, chặn khởi tạo lại, chặn sai CSRF, sai Host', async () => {
    const again = await t.app.inject({ method: 'POST', url: '/api/v1/setup', headers: { host: '127.0.0.1' }, payload: { fullName: 'X', username: 'xxx', password: 'xxxxxxxx1' } });
    expect(again.statusCode).toBe(409);
    const me = await owner.ok('GET', '/auth/me');
    expect(me.role).toBe('owner');
    expect(me.permissions).toContain('settings.manage');
    const noCsrf = await t.app.inject({ method: 'PUT', url: '/api/v1/shop', headers: { host: '127.0.0.1', cookie: owner.cookie }, payload: { name: 'A' } });
    expect(noCsrf.statusCode).toBe(403);
    const badHost = await t.app.inject({ method: 'GET', url: '/api/v1/health', headers: { host: 'evil.com' } });
    expect(badHost.statusCode).toBe(421);
  });

  it('thông tin cơ sở: mặc định, chủ cơ sở sửa được', async () => {
    expect((await owner.ok('GET', '/shop')).name).toBe('HOLO Delivery');
    const s = await owner.ok('PUT', '/shop', { name: 'Giao Hàng 68', address: '68 Phố Thử', phone: '0900000000', codFeeMin: 6000 });
    expect(s.name).toBe('Giao Hàng 68');
    expect(s.codFeeMin).toBe(6000);
    expect(s.returnFeePercent).toBe(50);
    expect((await owner.req('PUT', '/shop', { name: '' })).statusCode).toBe(422);
  });

  it('tài khoản theo vai trò và phân quyền (đặc tả mục 9)', async () => {
    for (const [username, role] of [
      ['quanly', 'manager'],
      ['dieuphoi', 'dispatcher'],
      ['taixean', 'driver'],
      ['kho', 'hub'],
    ] as const) {
      const u = await owner.ok('POST', '/users', { username, fullName: username, role, password: 'matkhau123' });
      expect(u.role).toBe(role);
    }
    expect((await owner.req('POST', '/users', { username: 'x1', fullName: 'X', role: 'owner', password: 'matkhau123' })).statusCode).toBe(422);
    expect((await owner.req('POST', '/users', { username: 'quanly', fullName: 'Trùng', role: 'dispatcher', password: 'matkhau123' })).statusCode).toBe(409);

    const ql = new Client(t.app);
    const me = await ql.login('quanly', 'matkhau123');
    expect(me.permissions).toContain('order.cancel');
    expect(me.permissions).toContain('payout.manage');
    expect(me.permissions).not.toContain('settings.manage');
    // Quản lý không sửa thông tin cơ sở, không quản lý tài khoản
    expect((await ql.req('PUT', '/shop', { name: 'X' })).statusCode).toBe(403);
    expect((await ql.req('GET', '/users')).statusCode).toBe(403);

    const tho = new Client(t.app);
    expect((await tho.login('taixean', 'matkhau123')).permissions).toEqual(['order.view', 'trip.work']);
    expect((await tho.ok('GET', '/shop')).name).toBe('Giao Hàng 68');
    // Tài xế không nhận đơn, không điều phối, không xem báo cáo, không đối soát
    expect((await tho.req('POST', '/hub/scan', { action: 'receive', code: 'GH-1' })).statusCode).toBe(403);
    expect((await tho.req('GET', '/payouts')).statusCode).toBe(403);
    expect((await tho.req('GET', '/reports?from=2026-01-01&to=2026-01-31')).statusCode).toBe(403);
    expect((await tho.req('GET', '/cod')).statusCode).toBe(403);

    // Không khóa được tài khoản chủ cơ sở
    const list = await owner.ok('GET', '/users');
    const own = list.find((u: { role: string }) => u.role === 'owner');
    expect((await owner.req('PUT', `/users/${own.id}`, { username: 'owner', fullName: 'Chủ', role: 'manager', active: false })).statusCode).toBe(403);
  });
});
