// SPDX-License-Identifier: GPL-3.0-or-later
// Excel đơn hàng hằng ngày: tùy chọn trong Cài đặt > Sao lưu, mặc định bật, giữ 5 bản gần nhất.
// Đơn hàng của HOLO Delivery = vận đơn nhận trong ngày (trạng thái, COD, phí) + các lần giao trong ngày.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { Client } from './helpers.ts';
import { DAY, DAY_MS, HOUR, key, makeWorld, newOrder, runningTrip, sortedOrder, type World } from './helpers-dl.ts';
import { exportOrdersExcel, ordersExcelDir, runDailyOrdersExcel } from '../apps/server/src/app/ordersExcel.ts';

// exceljs là phụ thuộc của apps/server, nạp từ đó để đọc lại file đã xuất.
const ExcelJS = createRequire(new URL('../apps/server/package.json', import.meta.url))('exceljs') as typeof import('exceljs');

let w: World;
let tmp: string;
const FILE = `DonHang_${DAY}.xlsx`;

beforeEach(async () => {
  w = await makeWorld();
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dl-excel-'));
  (w.t.ctx.opts as { dataDir: string }).dataDir = tmp;
});
afterEach(async () => {
  await w.t.app.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

/** Ngày DAY: một đơn giao thành công có thu hộ, một đơn giao thất bại hẹn lại, một đơn đã hủy. */
async function dayOfWork() {
  const a = await sortedOrder(w, { cod: 300000, sender: 'Shop Áo Thử', phone: '0900000011' });
  const b = await sortedOrder(w, { cod: 0, phone: '0900000012', sender: 'Shop Bánh Thử' });
  const c = (await newOrder(w, { phone: '0900000013', sender: 'Chị Thử' })).order;
  await w.owner.ok('POST', `/orders/${c.id}/cancel`, { from: 'new', reason: 'người gửi không gửi nữa' });
  const trip = await runningTrip(w, [a.id, b.id]);
  await w.driverAn.ok('POST', `/trips/${trip}/stops/${a.id}/deliver`, { clientKey: key(), from: 'out', receivedBy: 'Anh Nhận', collected: 300000, method: 'cash' });
  await w.driverAn.ok('POST', `/trips/${trip}/stops/${b.id}/fail`, { clientKey: key(), from: 'out', reason: 'absent', action: 'retry', retryAt: w.clock.now + 20 * HOUR });
  return { a, b, c };
}

const read = async (name: string) => {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(path.join(ordersExcelDir(w.t.ctx), name));
  return wb;
};

describe('Excel đơn hàng hằng ngày', () => {
  it('mặc định bật; hôm nay chưa xuất, qua ngày thì xuất đúng 1 file có vận đơn và lần giao; chạy lại không xuất trùng', async () => {
    expect((await w.owner.ok('GET', '/backup/orders-excel')).enabled).toBe(true);
    const { a } = await dayOfWork();
    expect(await runDailyOrdersExcel(w.t.ctx)).toEqual([]); // ngày đang làm chưa xuất
    w.clock.now += DAY_MS;
    expect(await runDailyOrdersExcel(w.t.ctx)).toEqual([FILE]);
    expect(await runDailyOrdersExcel(w.t.ctx)).toEqual([]);

    const wb = await read(FILE);
    const orders = wb.getWorksheet('Vận đơn')!;
    expect(orders.rowCount).toBe(4); // tiêu đề + 3 đơn, cả đơn đã hủy
    const row = orders.getRow(2);
    expect(row.getCell(1).value).toBe(a.code);
    expect(row.getCell(2).value).toMatch(/^\d{2}:\d{2} 15\/12\/2026$/); // giờ cơ sở, không phụ thuộc giờ máy
    expect(row.getCell(3).value).toBe('Giao thành công');
    expect(row.getCell(12).value).toBe(300000); // Thu hộ (COD)
    expect(row.getCell(15).value).toBe(a.feeTotal); // Tổng phí
    expect(orders.getColumn(12).numFmt).toBe('#,##0');
    expect(orders.getRow(4).getCell(3).value).toBe('Đã hủy');
    expect(String(orders.getRow(4).getCell(19).value)).toContain('người gửi không gửi nữa');
    const att = wb.getWorksheet('Lần giao')!;
    expect(att.rowCount).toBe(3);
    expect(att.getRow(2).getCell(6).value).toBe('Giao thành công');
    expect(att.getRow(2).getCell(10).value).toBe(300000);
    expect(att.getRow(2).getCell(11).value).toBe('Tiền mặt');
    expect(att.getRow(3).getCell(6).value).toBe('Giao thất bại');
    expect(att.getRow(3).getCell(8).value).toBe('Hẹn lại');
  });

  it('API liệt kê, bật tắt và tải về; quản lý không có quyền; tên file lạ bị chặn', async () => {
    await dayOfWork();
    w.clock.now += DAY_MS;
    await runDailyOrdersExcel(w.t.ctx);
    const owner = new Client(w.t.app);
    await owner.login('owner', 'owner12345'); // đăng nhập lại sau khi đồng hồ qua ngày
    const list = await owner.ok('GET', '/backup/orders-excel');
    expect(list.enabled).toBe(true);
    expect(list.keep).toBe(5);
    expect(list.items.map((f: { name: string }) => f.name)).toEqual([FILE]);
    const dl = await owner.req('GET', `/backup/orders-excel/${FILE}/download`);
    expect(dl.statusCode).toBe(200);
    expect(dl.headers['content-type']).toContain('spreadsheetml');
    expect((await owner.req('GET', '/backup/orders-excel/..%2Fdelivery.db/download')).statusCode).toBe(422);
    expect((await owner.req('GET', '/backup/orders-excel/DonHang_2026-01-01.xlsx/download')).statusCode).toBe(404);
    await owner.ok('POST', '/users', { username: 'quanly', fullName: 'Quản lý', role: 'manager', password: 'matkhau123' });
    const manager = new Client(w.t.app);
    await manager.login('quanly', 'matkhau123');
    expect((await manager.req('GET', '/backup/orders-excel')).statusCode).toBe(403);
    expect((await manager.req('GET', `/backup/orders-excel/${FILE}/download`)).statusCode).toBe(403);
    expect((await manager.req('PUT', '/backup/orders-excel', { enabled: false })).statusCode).toBe(403);
  });

  it('giữ 5 bản gần nhất, không xóa file khác', async () => {
    await dayOfWork();
    const dir = ordersExcelDir(w.t.ctx);
    for (let d = 1; d <= 6; d++) fs.writeFileSync(path.join(dir, `DonHang_2026-12-0${d}.xlsx`), 'x');
    fs.writeFileSync(path.join(dir, 'ghi-chu.txt'), 'không phải file Excel đơn, không được xóa');
    expect(await exportOrdersExcel(w.t.ctx, DAY)).toBe(FILE);
    const kept = fs.readdirSync(dir).filter((f) => f.startsWith('DonHang_')).sort();
    expect(kept).toEqual(['DonHang_2026-12-03.xlsx', 'DonHang_2026-12-04.xlsx', 'DonHang_2026-12-05.xlsx', 'DonHang_2026-12-06.xlsx', FILE]);
    expect(fs.existsSync(path.join(dir, 'ghi-chu.txt'))).toBe(true);
  });

  it('máy tắt nhiều ngày thì xuất bù, chỉ ngày có đơn mới có file', async () => {
    await dayOfWork();
    w.clock.now += 3 * DAY_MS;
    expect(await runDailyOrdersExcel(w.t.ctx)).toEqual([FILE]);
    expect(w.t.ctx.getMeta('orders_excel_last_day')).toBe('2026-12-17');
  });

  it('ngày không có đơn không tạo file; tắt tùy chọn thì không xuất', async () => {
    expect(await exportOrdersExcel(w.t.ctx, DAY)).toBeNull();
    await w.owner.ok('PUT', '/backup/orders-excel', { enabled: false });
    expect((await w.owner.ok('GET', '/backup/orders-excel')).enabled).toBe(false);
    await dayOfWork();
    w.clock.now += DAY_MS;
    expect(await runDailyOrdersExcel(w.t.ctx)).toEqual([]);
    expect(fs.readdirSync(ordersExcelDir(w.t.ctx))).toEqual([]);
  });
});
