// SPDX-License-Identifier: GPL-3.0-or-later
// Báo cáo theo khoảng ngày (BR-25, BR-36) và xuất Excel cho báo cáo, danh sách đơn, bảng tiền công.
import ExcelJS from 'exceljs';
import {
  CLAIM_STATES,
  FAIL_REASON_LABELS,
  FEE_PAYER_LABELS,
  ORDER_STATUS_LABELS,
  PAY_METHODS,
  PAY_METHOD_LABELS,
  feeTotal,
  fuelNorm,
  rate,
  settleAmount,
  translate,
  utilization,
  type ClaimState,
  type FailReason,
  type Lang,
  type OrderListItemDto,
  type PayMethod,
  type ReportDto,
} from '@delivery/shared';
import type { Actor, AppContext } from '../core/context.ts';
import type { Row } from '../db/database.ts';
import { requirePerm } from './perm.ts';
import { payroll } from './payroll.ts';
import { feePaid, statusCounts } from './orders.ts';
import { getShop, shopDateTime, shopDay } from './shop.ts';

const HOUR_MS = 3_600_000;

export function report(ctx: AppContext, actor: Actor, from: string, to: string): ReportDto {
  requirePerm(actor, 'report.view');
  const q = (sql: string, ...p: (string | number)[]) => ctx.db.all<Row>(sql, ...p);
  const one = (sql: string, ...p: (string | number)[]) => ctx.db.get<Row>(sql, ...p)!;
  // Đơn khép trong kỳ (theo ngày khép)
  const closed = q(
    "SELECT o.*, r.name AS route_name, r.sla_hours, c.name AS c_name FROM orders o JOIN customers c ON c.id = o.sender_id LEFT JOIN routes r ON r.id = o.route_id WHERE o.status IN ('delivered','returned','lost') AND o.closed_day >= ? AND o.closed_day <= ?",
    from,
    to,
  );
  const delivered = closed.filter((o) => o.status === 'delivered');
  const returned = closed.filter((o) => o.status === 'returned');
  const lost = closed.filter((o) => o.status === 'lost');
  const feeOf = (o: Row) => (o.status === 'lost' ? 0 : feeTotal({ fee: o.fee, surcharge: o.surcharge, discount: o.discount }) + (o.status === 'returned' ? o.return_fee : 0));
  const received = one('SELECT COUNT(*) AS n FROM orders WHERE day >= ? AND day <= ?', from, to).n as number;
  const cancelled = one("SELECT COUNT(*) AS n FROM orders WHERE status = 'cancelled' AND closed_day >= ? AND closed_day <= ?", from, to).n as number;
  // Thành công lần đầu tính trên mọi đơn đã khép có đi giao (cả đơn hoàn, thất lạc), không chỉ đơn giao được
  const attempted = closed.filter((o) => o.attempts > 0);
  const firstOk = delivered.filter((o) => o.attempts === 1).length;
  const avg = (xs: number[]) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length / 60_000) : null);
  const withDeadline = delivered
    .map((o) => ({ o, dl: (o.due_at as number | null) ?? (o.sla_hours > 0 && o.received_at ? o.received_at + o.sla_hours * HOUR_MS : null) }))
    .filter((x): x is { o: Row; dl: number } => x.dl !== null);
  const failRows = q("SELECT reason, COUNT(*) AS n FROM attempts WHERE result = 'failed' AND day >= ? AND day <= ? GROUP BY reason ORDER BY n DESC", from, to);
  const feeRevenue = closed.reduce((a, o) => a + feeOf(o), 0);
  const comp = one("SELECT COALESCE(SUM(amount),0) AS a, COALESCE(SUM(deduct_amount),0) AS d FROM claims WHERE state = 'accepted' AND decided_day >= ? AND decided_day <= ?", from, to);
  const pay = payroll(ctx, actor, from, to);
  const tripCosts = one('SELECT COALESCE(SUM(amount),0) AS s FROM trip_costs WHERE day >= ? AND day <= ?', from, to).s as number;
  const grossProfit = feeRevenue - pay.total.dropPay - pay.total.hourlyPay - tripCosts - (comp.a as number) + (comp.d as number);

  // COD
  const codCollected = one("SELECT COALESCE(SUM(amount),0) AS s FROM order_payments WHERE kind = 'collect' AND day >= ? AND day <= ?", from, to).s as number;
  const codHeld = one("SELECT COALESCE(SUM(amount),0) AS s FROM order_payments WHERE kind = 'collect' AND collector_staff_id IS NOT NULL AND remit_id IS NULL").s as number;
  const expenseHeld = one("SELECT COALESCE(SUM(amount),0) AS s FROM trip_costs WHERE paid_by = 'driver' AND remit_id IS NULL").s as number;
  // COD chưa đối soát: đơn đã giao thành công chưa chuyển trả người gửi (cả phần tài xế còn giữ)
  const codUnsettled = one("SELECT COALESCE(SUM(cod),0) AS s FROM orders WHERE status = 'delivered' AND payout_id IS NULL").s as number;
  const paidOut = one('SELECT COALESCE(SUM(amount),0) AS s FROM payouts WHERE day >= ? AND day <= ?', from, to).s as number;
  const byMethod = Object.fromEntries(PAY_METHODS.map((m) => [m, 0])) as Record<PayMethod, number>;
  for (const r of q("SELECT method, SUM(CASE WHEN kind = 'refund' THEN -amount ELSE amount END) AS s FROM order_payments WHERE day >= ? AND day <= ? GROUP BY method", from, to))
    byMethod[r.method as PayMethod] = r.s;

  // Theo ngày
  const days = new Map<string, ReportDto['byDay'][number]>();
  const dayRow = (d: string) => days.get(d) ?? days.set(d, { day: d, received: 0, delivered: 0, failed: 0, fee: 0 }).get(d)!;
  for (const r of q('SELECT day, COUNT(*) AS n FROM orders WHERE day >= ? AND day <= ? GROUP BY day', from, to)) dayRow(r.day).received = r.n;
  for (const r of q("SELECT day, SUM(CASE WHEN result = 'delivered' THEN 1 ELSE 0 END) AS ok, SUM(CASE WHEN result = 'failed' THEN 1 ELSE 0 END) AS bad FROM attempts WHERE day >= ? AND day <= ? GROUP BY day", from, to)) {
    dayRow(r.day).delivered = r.ok;
    dayRow(r.day).failed = r.bad;
  }
  for (const o of closed) dayRow(o.closed_day).fee += feeOf(o);

  // Lãi tuyến: doanh thu phí theo tuyến của đơn − tiền công theo đơn, giờ công và chi phí các chuyến của tuyến
  const routes = new Map<string, ReportDto['byRoute'][number]>();
  const routeRow = (id: string | null, name: string) => {
    const k = id ?? '';
    return routes.get(k) ?? routes.set(k, { routeId: id, name, orders: 0, delivered: 0, returned: 0, successRate: null, fee: 0, driverCost: 0, tripCosts: 0, profit: 0 }).get(k)!;
  };
  for (const o of closed) {
    const r = routeRow(o.route_id ?? null, o.route_name ?? '');
    r.orders += 1;
    if (o.status === 'delivered') r.delivered += 1;
    if (o.status === 'returned') r.returned += 1;
    r.fee += feeOf(o);
  }
  for (const r of q(
    "SELECT t.route_id, r.name, SUM(t.pay) AS pay FROM trips t LEFT JOIN routes r ON r.id = t.route_id WHERE t.status = 'done' AND t.pay_day >= ? AND t.pay_day <= ? GROUP BY t.route_id",
    from,
    to,
  ))
    routeRow(r.route_id ?? null, r.name ?? '').driverCost += r.pay;
  for (const r of q(
    "SELECT o.route_id, r.name, SUM(a.drop_pay) AS pay FROM attempts a JOIN orders o ON o.id = a.order_id LEFT JOIN routes r ON r.id = o.route_id WHERE a.result = 'delivered' AND a.day >= ? AND a.day <= ? GROUP BY o.route_id",
    from,
    to,
  ))
    routeRow(r.route_id ?? null, r.name ?? '').driverCost += r.pay;
  for (const r of q('SELECT t.route_id, r.name, SUM(c.amount) AS s FROM trip_costs c JOIN trips t ON t.id = c.trip_id LEFT JOIN routes r ON r.id = t.route_id WHERE c.day >= ? AND c.day <= ? GROUP BY t.route_id', from, to))
    routeRow(r.route_id ?? null, r.name ?? '').tripCosts += r.s;
  for (const r of routes.values()) {
    r.successRate = rate(r.delivered, r.orders);
    r.profit = r.fee - r.driverCost - r.tripCosts;
  }

  // Theo tài xế
  const byDriver = q(
    `SELECT s.id, s.name,
       (SELECT COUNT(*) FROM trips t WHERE t.driver_staff_id = s.id AND t.status = 'done' AND t.pay_day >= ? AND t.pay_day <= ?) AS trips,
       (SELECT COALESCE(SUM(t.minutes),0) FROM trips t WHERE t.driver_staff_id = s.id AND t.status = 'done' AND t.pay_day >= ? AND t.pay_day <= ?) AS minutes,
       (SELECT COUNT(*) FROM attempts a WHERE a.staff_id = s.id AND a.result = 'delivered' AND a.day >= ? AND a.day <= ?) AS ok,
       (SELECT COUNT(*) FROM attempts a WHERE a.staff_id = s.id AND a.result = 'failed' AND a.day >= ? AND a.day <= ?) AS bad,
       (SELECT COALESCE(SUM(a.collected),0) FROM attempts a WHERE a.staff_id = s.id AND a.result = 'delivered' AND a.day >= ? AND a.day <= ?) AS cod
     FROM staff s WHERE s.is_driver = 1`,
    from,
    to,
    from,
    to,
    from,
    to,
    from,
    to,
    from,
    to,
  )
    .filter((r) => r.trips || r.ok || r.bad)
    .map((r) => ({ staffId: r.id, name: r.name, trips: r.trips, stops: r.ok + r.bad, delivered: r.ok, failed: r.bad, successRate: rate(r.ok, r.ok + r.bad), cod: r.cod, minutes: r.minutes }))
    .sort((a, b) => b.delivered - a.delivered);

  // Công suất xe (BR-36)
  const nDays = Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1;
  const hours = getShop(ctx).vehicleHoursPerDay;
  const byVehicle = q(
    `SELECT h.id, h.name, h.plate, h.fuel_per_100km, COUNT(t.id) AS trips, COALESCE(SUM(t.minutes),0) AS minutes, COALESCE(SUM(t.km),0) AS km
     FROM vehicles h JOIN trips t ON t.vehicle_id = h.id AND t.status = 'done' AND t.pay_day >= ? AND t.pay_day <= ? GROUP BY h.id`,
    from,
    to,
  ).map((v) => {
    const c = one(
      "SELECT COALESCE(SUM(CASE WHEN c.kind = 'fuel' THEN c.amount ELSE 0 END),0) AS fuel, COALESCE(SUM(c.liters),0) AS liters, COALESCE(SUM(CASE WHEN c.kind <> 'fuel' THEN c.amount ELSE 0 END),0) AS other FROM trip_costs c JOIN trips t ON t.id = c.trip_id WHERE t.vehicle_id = ? AND c.day >= ? AND c.day <= ?",
      v.id,
      from,
      to,
    );
    return {
      vehicleId: v.id,
      name: v.name,
      plate: v.plate,
      trips: v.trips,
      minutes: v.minutes,
      utilization: utilization(v.minutes, nDays, hours),
      km: v.km,
      fuelCost: c.fuel,
      fuelLiters: c.liters,
      fuelNormLiters: fuelNorm(v.km, v.fuel_per_100km),
      otherCosts: c.other,
    };
  });

  const senders = new Map<string, ReportDto['bySender'][number]>();
  for (const o of closed) {
    const s = senders.get(o.sender_id) ?? senders.set(o.sender_id, { customerId: o.sender_id, name: o.c_name, orders: 0, delivered: 0, returned: 0, cod: 0, fee: 0 }).get(o.sender_id)!;
    s.orders += 1;
    if (o.status === 'delivered') {
      s.delivered += 1;
      s.cod += o.cod;
    }
    if (o.status === 'returned') s.returned += 1;
    s.fee += feeOf(o);
  }
  const claims = Object.fromEntries(CLAIM_STATES.map((s) => [s, 0])) as Record<ClaimState, number>;
  for (const r of q("SELECT state, COUNT(*) AS n FROM claims WHERE state = 'open' OR (decided_day >= ? AND decided_day <= ?) GROUP BY state", from, to)) claims[r.state as ClaimState] = r.n;
  // Thu chi ngoài đơn (không tính chuyển trả người gửi và chi phí chuyến, đã có ở trên)
  const cash = q(
    `SELECT kind, category, SUM(amount) AS amount FROM cash_entries WHERE deleted_at IS NULL AND day >= ? AND day <= ? AND id NOT IN (SELECT cash_entry_id FROM trip_costs WHERE cash_entry_id IS NOT NULL)
     AND category NOT IN ('Chuyển trả người gửi','Người gửi nộp phí') GROUP BY kind, category ORDER BY kind, amount DESC`,
    from,
    to,
  ).map((r) => ({ kind: r.kind, category: r.category, amount: r.amount }));
  const cashIn = cash.filter((c) => c.kind === 'in').reduce((a, c) => a + c.amount, 0);
  const cashOut = cash.filter((c) => c.kind === 'out').reduce((a, c) => a + c.amount, 0);
  const { late: _late, unsorted: _unsorted, ...wip } = statusCounts(ctx);
  return {
    from,
    to,
    received,
    delivered: delivered.length,
    returned: returned.length,
    lost: lost.length,
    cancelled,
    successRate: rate(delivered.length, closed.length),
    firstAttemptRate: rate(firstOk, attempted.length),
    failedAttempts: failRows.reduce((a, r) => a + (r.n as number), 0),
    failReasons: failRows.map((r) => ({ reason: r.reason as FailReason, count: r.n })),
    avgDeliverMin: avg(delivered.map((o) => o.delivered_at - o.created_at)),
    avgHubToDeliverMin: avg(delivered.filter((o) => o.received_at).map((o) => o.delivered_at - o.received_at)),
    onTimeRate: rate(withDeadline.filter((x) => x.o.delivered_at <= x.dl).length, withDeadline.length),
    feeRevenue,
    returnFees: returned.reduce((a, o) => a + o.return_fee, 0),
    discount: closed.reduce((a, o) => a + o.discount, 0),
    surcharge: closed.reduce((a, o) => a + o.surcharge, 0),
    compensation: comp.a,
    deducted: comp.d,
    dropPay: pay.total.dropPay,
    laborCost: pay.total.hourlyPay,
    tripCosts,
    grossProfit,
    codCollected,
    codHeld,
    expenseHeld,
    codUnsettled,
    paidOut,
    byMethod,
    byDay: [...days.values()].sort((a, b) => a.day.localeCompare(b.day)),
    byRoute: [...routes.values()].sort((a, b) => b.profit - a.profit),
    byDriver,
    byVehicle,
    bySender: [...senders.values()].sort((a, b) => b.orders - a.orders).slice(0, 50),
    claims,
    wip,
    cash,
    cashIn,
    cashOut,
    profit: grossProfit + cashIn - cashOut,
    newCustomers: one('SELECT COUNT(*) AS n FROM customers c WHERE (SELECT MIN(o.day) FROM orders o WHERE o.sender_id = c.id) BETWEEN ? AND ?', from, to).n as number,
  };
}

// ---------- Excel
const MONEY = '#,##0';

function sheet(wb: ExcelJS.Workbook, name: string, title: string, head: string[], rows: (string | number)[][], moneyCols: number[]) {
  const ws = wb.addWorksheet(name.slice(0, 31));
  ws.addRow([title]).font = { bold: true, size: 13 };
  ws.addRow([]);
  const h = ws.addRow(head);
  h.font = { bold: true };
  h.eachCell((c) => {
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
  });
  for (const r of rows) ws.addRow(r);
  ws.columns.forEach((c, i) => {
    c.width = i === 0 ? 24 : 15;
    if (moneyCols.includes(i)) c.numFmt = MONEY;
  });
  return ws;
}

export async function reportXlsx(ctx: AppContext, actor: Actor, from: string, to: string, lang: Lang): Promise<Buffer> {
  const r = report(ctx, actor, from, to);
  const tr = (s: string) => translate(lang, s);
  const range = `${getShop(ctx).name} · ${from} → ${to}`;
  const wb = new ExcelJS.Workbook();
  sheet(
    wb,
    tr('Tổng quan'),
    `${tr('Báo cáo')} ${range}`,
    [tr('Chỉ tiêu'), tr('Giá trị')],
    [
      [tr('Đơn nhận'), r.received],
      [tr('Giao thành công'), r.delivered],
      [tr('Đã hoàn người gửi'), r.returned],
      [tr('Thất lạc'), r.lost],
      [tr('Đã hủy'), r.cancelled],
      [tr('Tỷ lệ giao thành công (%)'), r.successRate ?? ''],
      [tr('Thành công lần đầu (%)'), r.firstAttemptRate ?? ''],
      [tr('Giao đúng hạn (%)'), r.onTimeRate ?? ''],
      [tr('Lần giao thất bại'), r.failedAttempts],
      [tr('Thời gian giao trung bình (phút)'), r.avgDeliverMin ?? ''],
      [tr('Doanh thu phí'), r.feeRevenue],
      [tr('Phí hoàn'), r.returnFees],
      [tr('Giảm phí'), r.discount],
      [tr('Bồi thường'), r.compensation],
      [tr('Trừ tiền công do bồi thường'), r.deducted],
      [tr('Tiền công theo đơn'), r.dropPay],
      [tr('Tiền giờ công'), r.laborCost],
      [tr('Chi phí chuyến'), r.tripCosts],
      [tr('Lãi gộp'), r.grossProfit],
      [tr('COD đã thu'), r.codCollected],
      [tr('Tài xế đang giữ tiền thu hộ'), r.codHeld],
      [tr('COD chưa đối soát người gửi'), r.codUnsettled],
      [tr('Đã chuyển trả người gửi'), r.paidOut],
      ...PAY_METHODS.map((m) => [tr(PAY_METHOD_LABELS[m]), r.byMethod[m]] as [string, number]),
      [tr('Thu khác'), r.cashIn],
      [tr('Chi'), r.cashOut],
      [tr('Lãi lỗ'), r.profit],
    ],
    [1],
  );
  sheet(wb, tr('Theo ngày'), range, [tr('Ngày'), tr('Đơn nhận'), tr('Giao thành công'), tr('Giao thất bại'), tr('Doanh thu phí')], r.byDay.map((d) => [d.day, d.received, d.delivered, d.failed, d.fee]), [4]);
  sheet(
    wb,
    tr('Lãi tuyến'),
    range,
    [tr('Tuyến'), tr('Đơn khép'), tr('Giao thành công'), tr('Đã hoàn'), tr('Tỷ lệ thành công (%)'), tr('Doanh thu phí'), tr('Tiền công tài xế'), tr('Chi phí chuyến'), tr('Lãi')],
    r.byRoute.map((x) => [x.name || tr('Chưa có tuyến'), x.orders, x.delivered, x.returned, x.successRate ?? '', x.fee, x.driverCost, x.tripCosts, x.profit]),
    [5, 6, 7, 8],
  );
  sheet(
    wb,
    tr('Theo tài xế'),
    range,
    [tr('Tài xế'), tr('Chuyến'), tr('Lần giao'), tr('Giao thành công'), tr('Giao thất bại'), tr('Tỷ lệ thành công (%)'), tr('Tiền đã thu'), tr('Giờ chạy')],
    r.byDriver.map((d) => [d.name, d.trips, d.stops, d.delivered, d.failed, d.successRate ?? '', d.cod, Math.round(d.minutes / 6) / 10]),
    [6],
  );
  sheet(wb, tr('Lý do thất bại'), range, [tr('Lý do'), tr('Số lần')], r.failReasons.map((f) => [tr(FAIL_REASON_LABELS[f.reason]), f.count]), []);
  sheet(
    wb,
    tr('Công suất xe'),
    range,
    [tr('Xe'), tr('Biển số'), tr('Chuyến'), tr('Giờ chạy'), tr('Công suất (%)'), tr('Km'), tr('Nhiên liệu (lít)'), tr('Định mức (lít)'), tr('Tiền nhiên liệu'), tr('Phí đường, chi khác')],
    r.byVehicle.map((v) => [v.name, v.plate, v.trips, Math.round(v.minutes / 6) / 10, v.utilization, v.km, v.fuelLiters, v.fuelNormLiters, v.fuelCost, v.otherCosts]),
    [8, 9],
  );
  sheet(wb, tr('Theo người gửi'), range, [tr('Người gửi'), tr('Đơn khép'), tr('Giao thành công'), tr('Đã hoàn'), tr('COD'), tr('Doanh thu phí')], r.bySender.map((s) => [s.name, s.orders, s.delivered, s.returned, s.cod, s.fee]), [4, 5]);
  sheet(wb, tr('Thu chi'), range, [tr('Nhóm'), tr('Loại'), tr('Số tiền')], r.cash.map((c) => [c.category, tr(c.kind === 'in' ? 'Thu' : 'Chi'), c.amount]), [2]);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

/** Danh sách đơn theo bộ lọc (xuất Excel). */
export async function ordersXlsx(ctx: AppContext, actor: Actor, list: OrderListItemDto[], lang: Lang): Promise<Buffer> {
  requirePerm(actor, 'order.view');
  const tr = (s: string) => translate(lang, s);
  const wb = new ExcelJS.Workbook();
  const rows = list.map((o) => {
    const full = ctx.db.get<Row>('SELECT * FROM orders WHERE id = ?', o.id)!;
    const settle = ['delivered', 'returned', 'lost'].includes(o.status)
      ? settleAmount({ status: o.status, cod: full.cod, feePayer: full.fee_payer, fee: full.fee, surcharge: full.surcharge, discount: full.discount, returnFee: full.return_fee, feePaid: feePaid(ctx, o.id) })
      : '';
    return [
      o.code,
      shopDateTime(ctx, o.createdAt),
      o.senderName,
      o.receiverName,
      o.receiverPhone,
      o.receiverAddress,
      o.routeName ?? '',
      o.parcels,
      Math.round(full.charge_g / 100) / 10,
      full.cod,
      feeTotal({ fee: full.fee, surcharge: full.surcharge, discount: full.discount }),
      tr(FEE_PAYER_LABELS[full.fee_payer as 'sender' | 'receiver']),
      tr(ORDER_STATUS_LABELS[o.status]),
      full.attempts,
      full.closed_at ? shopDateTime(ctx, full.closed_at) : '',
      settle,
      full.payout_id ? tr('Đã đối soát') : '',
    ];
  });
  sheet(
    wb,
    tr('Vận đơn'),
    `${tr('Vận đơn')} ${getShop(ctx).name} · ${shopDay(ctx, ctx.now())}`,
    [
      tr('Mã đơn'),
      tr('Ngày nhận'),
      tr('Người gửi'),
      tr('Người nhận'),
      tr('Số điện thoại'),
      tr('Địa chỉ giao'),
      tr('Tuyến'),
      tr('Số kiện'),
      tr('Trọng lượng tính cước (kg)'),
      tr('COD'),
      tr('Phí'),
      tr('Người trả phí'),
      tr('Trạng thái'),
      tr('Số lần giao'),
      tr('Ngày khép'),
      tr('Tiền đối soát'),
      tr('Đối soát'),
    ],
    rows,
    [9, 10, 15],
  );
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export async function payrollXlsx(ctx: AppContext, actor: Actor, from: string, to: string, lang: Lang): Promise<Buffer> {
  const p = payroll(ctx, actor, from, to);
  const tr = (s: string) => translate(lang, s);
  const wb = new ExcelJS.Workbook();
  const head = [tr('Nhân viên'), tr('Chuyến'), tr('Đơn giao thành công'), tr('Tiền theo đơn'), tr('Giờ công'), tr('Tiền giờ công'), tr('Thưởng'), tr('Lương cứng'), tr('Phạt'), tr('Tạm ứng'), tr('Còn nhận')];
  const line = (n: string, r: Omit<(typeof p.rows)[number], 'staffId' | 'name'>) => [n, r.trips, r.drops, r.dropPay, Math.round(r.laborMinutes / 6) / 10, r.hourlyPay, r.bonus, r.salary, r.penalty, r.advance, r.net];
  const ws = sheet(wb, tr('Tiền công'), `${tr('Bảng tiền công')} ${getShop(ctx).name} · ${from} → ${to}`, head, [...p.rows.map((r) => line(r.name, r)), line(tr('Tổng'), p.total)], [3, 5, 6, 7, 8, 9, 10]);
  ws.lastRow!.font = { bold: true };
  sheet(
    wb,
    tr('Khoản điều chỉnh'),
    `${from} → ${to}`,
    [tr('Ngày'), tr('Nhân viên'), tr('Loại'), tr('Số tiền'), tr('Ghi chú')],
    p.items.map((i) => [i.day, i.staffName, tr({ bonus: 'Thưởng', penalty: 'Phạt', advance: 'Tạm ứng', salary: 'Lương cứng' }[i.kind]), i.amount, i.note]),
    [3],
  );
  return Buffer.from(await wb.xlsx.writeBuffer());
}
