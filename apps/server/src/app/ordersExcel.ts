// SPDX-License-Identifier: GPL-3.0-or-later
// Xuất Excel danh sách đơn hằng ngày, cất cạnh bản sao lưu (tùy chọn trong Cài đặt > Sao lưu, mặc định bật).
// File Excel đọc được bằng Excel/Google Sheets mà không cần phần mềm: phòng khi máy hỏng hoặc cần đối chiếu nhanh.
//
// KHUÔN CHUNG cho các app HOLO (mẫu: HOLO POS): phần riêng của ngành chỉ là hàm dailyOrderSheets() bên dưới.
// Phần còn lại (lịch xuất, tên file, giữ 5 bản, tải về) giữ nguyên. HOLO Delivery chưa có thư mục sao lưu ngoài:
// bản sao lưu và file Excel nằm trong DL_BACKUP_DIR (mặc định <thư mục dữ liệu>/backups), file Excel ở thư mục con excel/.
import fs from 'node:fs';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { FAIL_REASON_LABELS, FEE_PAYER_LABELS, ORDER_STATUS_LABELS, PAY_METHOD_LABELS, type FailReason, type FeePayer, type OrderStatus, type PayMethod } from '@delivery/shared';
import type { Actor, AppContext } from '../core/context.ts';
import { badRequest, notFound } from '../core/errors.ts';
import { backupOptions } from '../core/backup.ts';
import type { Row } from '../db/database.ts';
import { requirePerm } from './perm.ts';
import { shopDateTime, shopDay } from './shop.ts';

/** Số file Excel giữ lại. */
export const ORDERS_EXCEL_KEEP = 5;
/** Khi máy tắt nhiều ngày, lúc bật lại xuất bù tối đa từng này ngày gần nhất. */
const CATCH_UP_DAYS = ORDERS_EXCEL_KEEP;
const SETTING = 'backupOrdersExcel';
const NAME_RE = /^DonHang_\d{4}-\d{2}-\d{2}\.xlsx$/;
const fileName = (day: string) => `DonHang_${day}.xlsx`;

export function ordersExcelEnabled(ctx: AppContext): boolean {
  return ctx.getSetting<boolean>(SETTING, true) !== false;
}

export function setOrdersExcelEnabled(ctx: AppContext, actor: Actor, enabled: boolean): { enabled: boolean } {
  requirePerm(actor, 'settings.manage');
  ctx.db.tx(() => {
    ctx.setSetting(SETTING, enabled);
    ctx.audit(actor, 'backup.orders_excel', 'settings', SETTING, { enabled });
  });
  return { enabled };
}

export function ordersExcelDir(ctx: AppContext): string {
  const d = path.join(backupOptions(ctx.opts.dataDir).dir, 'excel');
  fs.mkdirSync(d, { recursive: true });
  return d;
}

/** Ngày (yyyy-mm-dd) cách hôm nay `back` ngày theo lịch của cơ sở (tính trên chuỗi ngày, không phụ thuộc giờ mùa hè). */
function dayBefore(ctx: AppContext, back: number): string {
  const [y, m, d] = shopDay(ctx).split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d - back)).toISOString().slice(0, 10);
}

/** Giờ dạng hh:mm dd/mm/yyyy theo múi giờ cơ sở. */
function hm(ctx: AppContext, ms: number | null): string {
  if (!ms) return '';
  const [day, time] = shopDateTime(ctx, ms).split(' ') as [string, string];
  const [y, m, d] = day.split('-');
  return `${time} ${d}/${m}/${y}`;
}

interface Column {
  header: string;
  money?: boolean;
  width?: number;
}
export interface Sheet {
  title: string;
  columns: Column[];
  rows: (string | number)[][];
}

/**
 * PHẦN RIÊNG CỦA NGÀNH: các trang tính cho một ngày làm việc (yyyy-mm-dd, cột day của bảng).
 * HOLO Delivery: trang Vận đơn (đơn nhận trong ngày, mỗi đơn một dòng, cả đơn đã hủy kèm lý do)
 * + trang Lần giao (mọi lần giao thành công / thất bại ghi trong ngày, kể cả của đơn nhận ngày trước).
 */
export function dailyOrderSheets(ctx: AppContext, day: string): Sheet[] {
  const orders = ctx.db.all<Row>(
    `SELECT o.*, c.name AS s_name, c.phone AS s_phone, r.name AS route_name, t.code AS trip_code,
            (SELECT COUNT(*) FROM parcels p WHERE p.order_id = o.id) AS n_parcels
     FROM orders o JOIN customers c ON c.id = o.sender_id LEFT JOIN routes r ON r.id = o.route_id LEFT JOIN trips t ON t.id = o.trip_id
     WHERE o.day = ? ORDER BY o.created_at, o.code`,
    day,
  );
  const attempts = ctx.db.all<Row>(
    `SELECT a.*, o.code AS order_code, o.receiver_name, t.code AS trip_code, s.name AS driver_name
     FROM attempts a JOIN orders o ON o.id = a.order_id JOIN trips t ON t.id = a.trip_id JOIN staff s ON s.id = a.staff_id
     WHERE a.day = ? ORDER BY a.created_at`,
    day,
  );
  return [
    {
      title: 'Vận đơn',
      columns: [
        { header: 'Mã đơn', width: 18 },
        { header: 'Giờ nhận', width: 17 },
        { header: 'Trạng thái', width: 18 },
        { header: 'Người gửi', width: 22 },
        { header: 'SĐT người gửi', width: 14 },
        { header: 'Người nhận', width: 20 },
        { header: 'SĐT người nhận', width: 14 },
        { header: 'Địa chỉ giao', width: 32 },
        { header: 'Tuyến', width: 14 },
        { header: 'Số kiện', width: 8 },
        { header: 'Trọng lượng tính phí (kg)', width: 12 },
        { header: 'Thu hộ (COD)', money: true },
        { header: 'Phí giao', money: true },
        { header: 'Giảm phí', money: true },
        { header: 'Tổng phí', money: true },
        { header: 'Người trả phí', width: 18 },
        { header: 'Chuyến', width: 14 },
        { header: 'Số lần giao', width: 8 },
        { header: 'Ghi chú', width: 32 },
      ],
      rows: orders.map((o) => [
        o.code,
        hm(ctx, o.created_at),
        ORDER_STATUS_LABELS[o.status as OrderStatus] ?? o.status,
        o.s_name,
        o.s_phone,
        o.receiver_name,
        o.receiver_phone,
        o.receiver_address,
        o.route_name ?? '',
        o.n_parcels,
        Math.round(o.charge_g / 100) / 10,
        o.cod,
        o.fee + o.surcharge,
        o.discount,
        o.fee + o.surcharge - o.discount,
        FEE_PAYER_LABELS[o.fee_payer as FeePayer] ?? o.fee_payer,
        o.trip_code ?? '',
        o.attempts,
        o.status === 'cancelled' ? `Hủy: ${o.cancel_reason ?? ''}` : [o.fee_reason, o.delivery_note].filter(Boolean).join(' · '),
      ]),
    },
    {
      title: 'Lần giao',
      columns: [
        { header: 'Mã đơn', width: 18 },
        { header: 'Giờ', width: 17 },
        { header: 'Chuyến', width: 14 },
        { header: 'Tài xế', width: 16 },
        { header: 'Lần', width: 6 },
        { header: 'Kết quả', width: 14 },
        { header: 'Lý do thất bại', width: 24 },
        { header: 'Xử lý', width: 10 },
        { header: 'Người nhận hàng', width: 20 },
        { header: 'Tiền thu', money: true },
        { header: 'Hình thức', width: 14 },
        { header: 'Ghi chú', width: 30 },
      ],
      rows: attempts.map((a) => [
        a.order_code,
        hm(ctx, a.created_at),
        a.trip_code,
        a.driver_name,
        a.n,
        a.result === 'delivered' ? 'Giao thành công' : 'Giao thất bại',
        a.reason ? (FAIL_REASON_LABELS[a.reason as FailReason] ?? a.reason) : '',
        a.action === 'retry' ? 'Hẹn lại' : a.action === 'return' ? 'Hoàn hàng' : '',
        a.result === 'delivered' ? [a.received_by, a.relation].filter(Boolean).join(', ') : '',
        a.collected,
        a.method ? (PAY_METHOD_LABELS[a.method as PayMethod] ?? a.method) : '',
        a.note,
      ]),
    },
  ];
}

async function toXlsx(sheets: Sheet[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  for (const s of sheets) {
    const ws = wb.addWorksheet(s.title.slice(0, 31));
    const h = ws.addRow(s.columns.map((c) => c.header));
    h.font = { bold: true };
    h.eachCell((c) => {
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
    });
    for (const r of s.rows) ws.addRow(r);
    s.columns.forEach((c, i) => {
      const col = ws.getColumn(i + 1);
      col.width = c.width ?? 14;
      if (c.money) col.numFmt = '#,##0';
    });
    ws.views = [{ state: 'frozen', ySplit: 1 }];
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

function prune(dir: string): void {
  const files = fs
    .readdirSync(dir)
    .filter((f) => NAME_RE.test(f))
    .sort()
    .reverse();
  for (const f of files.slice(ORDERS_EXCEL_KEEP)) fs.rmSync(path.join(dir, f), { force: true });
}

/** Ghi file Excel của một ngày (ghi đè nếu đã có). Ngày không có đơn, không có lần giao thì không tạo file. Trả tên file hoặc null. */
export async function exportOrdersExcel(ctx: AppContext, day: string): Promise<string | null> {
  const sheets = dailyOrderSheets(ctx, day);
  if (sheets.every((s) => s.rows.length === 0)) return null;
  const name = fileName(day);
  const dir = ordersExcelDir(ctx);
  fs.writeFileSync(path.join(dir, name), await toXlsx(sheets));
  prune(dir);
  return name;
}

/**
 * Gọi định kỳ (cùng nhịp sao lưu hằng ngày). Xuất các ngày đã kết thúc chưa xuất, tối đa CATCH_UP_DAYS ngày gần nhất.
 * Hôm nay chưa xuất vì còn đang nhận đơn, đang giao.
 */
export async function runDailyOrdersExcel(ctx: AppContext): Promise<string[]> {
  if (!ordersExcelEnabled(ctx)) return [];
  const yesterday = dayBefore(ctx, 1);
  const last = ctx.getMeta('orders_excel_last_day') ?? '';
  if (last >= yesterday) return [];
  const done: string[] = [];
  for (let back = CATCH_UP_DAYS; back >= 1; back--) {
    const day = dayBefore(ctx, back);
    if (day <= last) continue;
    const name = await exportOrdersExcel(ctx, day);
    if (name) done.push(name);
  }
  ctx.setMeta('orders_excel_last_day', yesterday);
  return done;
}

export function listOrdersExcel(ctx: AppContext, actor: Actor) {
  requirePerm(actor, 'settings.manage');
  const dir = ordersExcelDir(ctx);
  const items = fs
    .readdirSync(dir)
    .filter((f) => NAME_RE.test(f))
    .sort()
    .reverse()
    .map((f) => {
      const st = fs.statSync(path.join(dir, f));
      return { name: f, size: st.size, createdAt: st.mtimeMs };
    });
  return { enabled: ordersExcelEnabled(ctx), keep: ORDERS_EXCEL_KEEP, items };
}

export function readOrdersExcel(ctx: AppContext, actor: Actor, name: string): Buffer {
  requirePerm(actor, 'settings.manage');
  if (!NAME_RE.test(name)) throw badRequest('Tên file không hợp lệ');
  const f = path.join(ordersExcelDir(ctx), name);
  if (!fs.existsSync(f)) throw notFound('File');
  return fs.readFileSync(f);
}
