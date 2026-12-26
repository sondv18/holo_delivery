// SPDX-License-Identifier: GPL-3.0-or-later
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { z } from 'zod';
import {
  CashCountInput,
  type MeDto,
  permissionsOf,
  ChangePasswordInput,
  LoginInput,
  CashEntryInput,
  ClaimDecideInput,
  ClaimInput,
  ClaimListQuery,
  CustomerInput,
  DeliverInput,
  FailInput,
  FeeAdjustInput,
  FeePaymentInput,
  FinishInput,
  HandoverInput,
  LaborEditInput,
  LoadScanInput,
  NoteInput,
  OrderCancelInput,
  OrderCreateInput,
  OrderEditInput,
  OrderListQuery,
  ParcelInput,
  PayoutInput,
  PayrollItemInput,
  PeriodInput,
  PhotoInput,
  RemitInput,
  ReopenInput,
  ReturnSenderInput,
  RouteInput,
  ScanInput,
  SetupInput,
  ShopInput,
  SortInput,
  StaffInput,
  StaffSalaryInput,
  StartInput,
  StopRemoveInput,
  StopsAddInput,
  SuggestQuery,
  ToReturnInput,
  TripCancelInput,
  TripCostInput,
  TripInput,
  TripUpdateInput,
  TripsQuery,
  UserInput,
  VehicleInput,
  buildVietQr,
} from '@delivery/shared';
import type { Actor, AppContext } from '../core/context.ts';
import { forbidden, unauthorized } from '../core/errors.ts';
import * as auth from '../app/auth.ts';
import { resetTopPassword, topAccounts } from '../app/recovery.ts';
import * as users from '../app/users.ts';
import * as shop from '../app/shop.ts';
import * as catalog from '../app/catalog.ts';
import * as orders from '../app/orders.ts';
import * as hub from '../app/hub.ts';
import * as trips from '../app/trips.ts';
import * as claims from '../app/claims.ts';
import * as payouts from '../app/payouts.ts';
import * as customers from '../app/customers.ts';
import * as cash from '../app/cash.ts';
import * as payroll from '../app/payroll.ts';
import * as reports from '../app/reports.ts';
import { reqLang, SESSION_COOKIE } from './app.ts';
import { backupOptions, createBackup } from '../core/backup.ts';
import * as ordersExcel from '../app/ordersExcel.ts';
import { checkForUpdate } from '../app/updateCheck.ts';
import { EXIT_INSTALL_UPDATE, prepareInstall, startUpdate, updateState } from '../app/selfUpdate.ts';
import { requirePerm } from '../app/perm.ts';

const actorOf = (req: FastifyRequest): Actor => {
  if (!req.actor) throw unauthorized();
  return req.actor;
};
const Id = z.object({ id: z.string().min(1).max(64) });
const Day = z.object({ day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() });

const xlsx = (reply: FastifyReply, name: string, buf: Buffer) =>
  reply
    .header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    .header('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(name)}`)
    .send(buf);
const requireView = (a: Actor) => requirePerm(a, 'order.view');

export async function registerRoutes(app: FastifyInstance, ctx: AppContext): Promise<void> {
  /** Đóng máy chủ sau khi trả lời xong; launcher đọc mã thoát để biết việc tiếp theo. */
  const exitSoon = (code: number) => {
    if (ctx.opts.exit) return ctx.opts.exit(code);
    setTimeout(() => {
      app.close().finally(() => {
        ctx.db.close();
        process.exit(code);
      });
    }, 100);
  };
  /** Máy khác trong mạng LAN không được đóng phần mềm và mở bộ cài trên máy này. */
  const onThisPc = (req: FastifyRequest) => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.ip);
  const ownerHere = (req: FastifyRequest) => {
    if (actorOf(req).role !== 'owner') throw forbidden();
    if (!onThisPc(req)) throw forbidden('Chỉ cập nhật được trên chính máy cài phần mềm');
  };
  const P = '/api/v1';

  // ---------- hệ thống / xác thực
  app.get(`${P}/health`, async () => ({ ok: true, version: ctx.opts.version }));

  // ---------- launcher bản Windows (xác thực bằng token trong file cục bộ, xem app.ts)
  app.post(`${P}/launcher/backup`, async () => {
    if (!auth.isSetupDone(ctx)) return { ok: false };
    return { ok: true, file: path.basename(createBackup(ctx.db, backupOptions(ctx.opts.dataDir), 'thu-cong')) };
  });
  // Đặt lại mật khẩu khi chủ quên (biểu tượng cạnh đồng hồ). Danh sách dạng văn bản: mỗi dòng tên đăng nhập<TAB>họ tên.
  app.get(`${P}/launcher/accounts`, async (_req, reply) => {
    const list = auth.isSetupDone(ctx) ? topAccounts(ctx) : [];
    return reply.type('text/plain; charset=utf-8').send(list.map((a) => `${a.username}\t${a.fullName.replace(/\s+/g, ' ')}\n`).join(''));
  });
  app.post(`${P}/launcher/reset-password`, async (req) => {
    const b = (req.body ?? {}) as { username?: unknown; password?: unknown };
    resetTopPassword(ctx, String(b.username ?? ''), String(b.password ?? ''), 'launcher');
    return { ok: true };
  });
  app.post(`${P}/launcher/shutdown`, async (_req, reply) => {
    if (auth.isSetupDone(ctx)) {
      try {
        createBackup(ctx.db, backupOptions(ctx.opts.dataDir), 'thoat');
      } catch (e) {
        app.log.error(e);
      }
    }
    reply.send({ ok: true });
    exitSoon(0);
    return reply;
  });
  // Mở trang hiện tại trong trình duyệt mặc định (Chrome, Edge…) của máy đang chạy máy chủ.
  // Chỉ bản chạy trên máy, và chỉ khi yêu cầu đến từ chính máy đó (không cho máy khác trong LAN mở trình duyệt ở đây).
  // Có bản phát hành mới hơn không (chỉ báo, không tự tải).
  // Cập nhật ngay (bản cài Windows): tải, sao lưu, rồi thoát để launcher mở bộ cài
  app.post(`${P}/system/update/start`, async (req) => {
    ownerHere(req);
    return startUpdate(ctx);
  });
  app.get(`${P}/system/update/status`, async (req) => {
    ownerHere(req);
    return updateState(ctx);
  });
  app.post(`${P}/system/update/install`, async (req, reply) => {
    ownerHere(req);
    const r = await prepareInstall(ctx, actorOf(req));
    reply.send({ ok: true, ...r });
    exitSoon(EXIT_INSTALL_UPDATE);
    return reply;
  });
  app.get(`${P}/system/update-check`, async (req) => {
    actorOf(req);
    const u = await checkForUpdate(ctx);
    return onThisPc(req) ? u : { ...u, canInstall: false };
  });
  app.post(`${P}/system/open-browser`, async (req) => {
    if (ctx.isServer) throw forbidden('Chức năng này chỉ dùng khi chạy trên một máy');
    if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.ip)) throw forbidden('Chỉ mở được trình duyệt trên chính máy chạy HOLO Delivery');
    const b = z.object({ path: z.string().max(500).regex(/^\/[\w\-/?=&.%]*$/) }).parse(req.body);
    // Host đã được kiểm tra ở app.ts (chỉ localhost khi chạy trên máy)
    const url = `http://${req.headers.host ?? '127.0.0.1'}${b.path}`;
    if (process.env.DL_NO_OPEN !== '1') {
      // Không đi qua cmd: dấu & trong địa chỉ sẽ bị cmd hiểu thành tách lệnh
      if (process.platform === 'win32') spawn('rundll32', ['url.dll,FileProtocolHandler', url], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
      else spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
    }
    return { ok: true, url };
  });
  app.get(`${P}/setup/status`, async () => ({
    setup: auth.isSetupDone(ctx),
    mode: ctx.isServer ? 'server' : 'desktop',
    needsToken: !!ctx.opts.server?.setupToken,
    version: ctx.opts.version,
  }));
  app.post(`${P}/setup`, async (req) => {
    auth.setup(ctx, SetupInput.parse(req.body));
    return { ok: true };
  });
  app.post(`${P}/auth/login`, async (req, reply) => {
    const r = auth.login(ctx, LoginInput.parse(req.body), req.ip, String(req.headers['user-agent'] ?? ''));
    reply.setCookie(SESSION_COOKIE, r.token, {
      path: '/',
      httpOnly: true,
      sameSite: 'lax',
      secure: !!ctx.opts.server?.secureCookie,
      maxAge: 30 * 24 * 3600,
    });
    return r.me;
  });
  app.post(`${P}/auth/logout`, async (req, reply) => {
    auth.logout(ctx, actorOf(req));
    reply.clearCookie(SESSION_COOKIE, { path: '/' });
    return { ok: true };
  });
  app.get(`${P}/auth/me`, async (req) => {
    const a = actorOf(req);
    const me: MeDto = { id: a.userId, username: a.username, fullName: a.fullName, role: a.role, permissions: permissionsOf(a.role), csrfToken: req.csrf ?? '' };
    return me;
  });
  app.post(`${P}/auth/password`, async (req) => {
    auth.changePassword(ctx, actorOf(req), ChangePasswordInput.parse(req.body));
    return { ok: true };
  });

  // ---------- thông tin cơ sở (tên hiện trên giao diện và giấy in)
  app.get(`${P}/shop`, async (req) => {
    actorOf(req);
    return shop.getShop(ctx);
  });
  app.put(`${P}/shop`, async (req) => shop.saveShop(ctx, actorOf(req), ShopInput.parse(req.body)));

  // ---------- tài khoản
  app.get(`${P}/users`, async (req) => users.listUsers(ctx, actorOf(req)));
  app.post(`${P}/users`, async (req) => users.saveUser(ctx, actorOf(req), null, UserInput.parse(req.body)));
  app.put(`${P}/users/:id`, async (req) => users.saveUser(ctx, actorOf(req), Id.parse(req.params).id, UserInput.parse(req.body)));


  // ---------- danh mục: tuyến, nhân viên, xe (ai đăng nhập cũng xem được để chọn)
  app.get(`${P}/routes`, async (req) => {
    actorOf(req);
    return catalog.listRoutes(ctx);
  });
  app.post(`${P}/routes`, async (req) => catalog.saveRoute(ctx, actorOf(req), null, RouteInput.parse(req.body)));
  app.put(`${P}/routes/:id`, async (req) => catalog.saveRoute(ctx, actorOf(req), Id.parse(req.params).id, RouteInput.parse(req.body)));
  app.get(`${P}/staff`, async (req) => {
    actorOf(req);
    return catalog.listStaff(ctx);
  });
  app.post(`${P}/staff`, async (req) => catalog.saveStaff(ctx, actorOf(req), null, StaffInput.parse(req.body)));
  app.put(`${P}/staff/:id`, async (req) => catalog.saveStaff(ctx, actorOf(req), Id.parse(req.params).id, StaffInput.parse(req.body)));
  app.get(`${P}/vehicles`, async (req) => {
    actorOf(req);
    return catalog.listVehicles(ctx);
  });
  app.post(`${P}/vehicles`, async (req) => catalog.saveVehicle(ctx, actorOf(req), null, VehicleInput.parse(req.body)));
  app.put(`${P}/vehicles/:id`, async (req) => catalog.saveVehicle(ctx, actorOf(req), Id.parse(req.params).id, VehicleInput.parse(req.body)));

  // ---------- vận đơn
  const OrderPhoto = z.object({ id: z.string().min(1).max(64), photoId: z.string().min(1).max(64) });
  const Quote = z.object({ routeId: z.string().min(1).max(64), parcels: z.array(ParcelInput).min(1).max(50), cod: z.number().int().min(0).max(1_000_000_000).default(0), express: z.boolean().default(false) });
  app.get(`${P}/orders`, async (req) => orders.listOrders(ctx, actorOf(req), OrderListQuery.parse(req.query)));
  app.get(`${P}/orders/counts`, async (req) => {
    requireView(actorOf(req));
    return orders.statusCounts(ctx);
  });
  app.get(`${P}/orders/export`, async (req, reply) => {
    const a = actorOf(req);
    const list = orders.listOrders(ctx, a, OrderListQuery.parse({ ...(req.query as object), limit: 500 }));
    return xlsx(reply, `van-don_${shop.shopDay(ctx)}.xlsx`, await reports.ordersXlsx(ctx, a, list, reqLang(req)));
  });
  app.post(`${P}/orders/quote`, async (req) => {
    const q = Quote.parse(req.body);
    return orders.previewFee(ctx, actorOf(req), q.routeId, q.parcels, q.cod, q.express);
  });
  app.post(`${P}/orders`, async (req) => orders.createOrder(ctx, actorOf(req), OrderCreateInput.parse(req.body)));
  app.get(`${P}/orders/:id`, async (req) => orders.getOrder(ctx, actorOf(req), Id.parse(req.params).id));
  app.put(`${P}/orders/:id`, async (req) => orders.updateOrder(ctx, actorOf(req), Id.parse(req.params).id, OrderEditInput.parse(req.body)));
  app.post(`${P}/orders/:id/fee`, async (req) => orders.adjustFee(ctx, actorOf(req), Id.parse(req.params).id, FeeAdjustInput.parse(req.body)));
  app.post(`${P}/orders/:id/payments`, async (req) => orders.payFee(ctx, actorOf(req), Id.parse(req.params).id, FeePaymentInput.parse(req.body)));
  app.post(`${P}/orders/:id/cancel`, async (req) => orders.cancelOrder(ctx, actorOf(req), Id.parse(req.params).id, OrderCancelInput.parse(req.body)));
  app.post(`${P}/orders/:id/to-return`, async (req) => orders.toReturn(ctx, actorOf(req), Id.parse(req.params).id, ToReturnInput.parse(req.body)));
  app.post(`${P}/orders/:id/return-sender`, async (req) => orders.returnToSender(ctx, actorOf(req), Id.parse(req.params).id, ReturnSenderInput.parse(req.body)));
  app.post(`${P}/orders/:id/notes`, async (req) => orders.addNote(ctx, actorOf(req), Id.parse(req.params).id, NoteInput.parse(req.body)));
  app.post(`${P}/orders/:id/photos`, async (req) => orders.addPhoto(ctx, actorOf(req), Id.parse(req.params).id, PhotoInput.parse(req.body)));
  app.get(`${P}/orders/:id/photos/:photoId`, async (req, reply) => {
    const p = OrderPhoto.parse(req.params);
    const ph = orders.getPhoto(ctx, actorOf(req), p.id, p.photoId);
    return reply.header('Content-Type', ph.mime).header('Cache-Control', 'private, max-age=86400').send(ph.data);
  });
  app.post(`${P}/orders/:id/claims`, async (req) => claims.addClaim(ctx, actorOf(req), Id.parse(req.params).id, ClaimInput.parse(req.body)));
  app.get(`${P}/claims`, async (req) => claims.listClaims(ctx, actorOf(req), ClaimListQuery.parse(req.query)));
  app.post(`${P}/claims/:id/decide`, async (req) => claims.decideClaim(ctx, actorOf(req), Id.parse(req.params).id, ClaimDecideInput.parse(req.body)));

  // ---------- kho: quét nhận, quét kiện quay về, phân tuyến
  app.post(`${P}/hub/scan`, async (req) => hub.scanAtHub(ctx, actorOf(req), ScanInput.parse(req.body)));
  app.post(`${P}/hub/sort`, async (req) => hub.sortOrders(ctx, actorOf(req), SortInput.parse(req.body)));

  // ---------- chuyến giao: lập, xếp đơn, quét lên xe, xuất phát, giao, thất bại, bàn giao, kết thúc, chi phí
  app.get(`${P}/trips`, async (req) => trips.board(ctx, actorOf(req), TripsQuery.parse(req.query)));
  app.post(`${P}/trips`, async (req) => trips.createTrip(ctx, actorOf(req), TripInput.parse(req.body)));
  app.get(`${P}/trips/suggest`, async (req) => trips.suggestDrivers(ctx, actorOf(req), SuggestQuery.parse(req.query)));
  app.get(`${P}/trips/vehicles`, async (req) => trips.suggestVehicles(ctx, actorOf(req), SuggestQuery.parse(req.query)));
  app.get(`${P}/trips/:id`, async (req) => trips.getTrip(ctx, actorOf(req), Id.parse(req.params).id));
  app.put(`${P}/trips/:id`, async (req) => trips.updateTrip(ctx, actorOf(req), Id.parse(req.params).id, TripUpdateInput.parse(req.body)));
  app.post(`${P}/trips/:id/cancel`, async (req) => trips.cancelTrip(ctx, actorOf(req), Id.parse(req.params).id, TripCancelInput.parse(req.body)));
  app.post(`${P}/trips/:id/stops`, async (req) => trips.addStops(ctx, actorOf(req), Id.parse(req.params).id, StopsAddInput.parse(req.body)));
  app.post(`${P}/trips/:id/stops/remove`, async (req) => trips.removeStop(ctx, actorOf(req), Id.parse(req.params).id, StopRemoveInput.parse(req.body)));
  app.post(`${P}/trips/:id/load`, async (req) => trips.loadScan(ctx, actorOf(req), Id.parse(req.params).id, LoadScanInput.parse(req.body)));
  app.post(`${P}/trips/:id/start`, async (req) => trips.startTrip(ctx, actorOf(req), Id.parse(req.params).id, StartInput.parse(req.body ?? {})));
  const Stop = z.object({ id: z.string().min(1).max(64), orderId: z.string().min(1).max(64) });
  app.post(`${P}/trips/:id/stops/:orderId/deliver`, async (req) => {
    const p = Stop.parse(req.params);
    return trips.deliver(ctx, actorOf(req), p.id, p.orderId, DeliverInput.parse(req.body));
  });
  app.post(`${P}/trips/:id/stops/:orderId/fail`, async (req) => {
    const p = Stop.parse(req.params);
    return trips.fail(ctx, actorOf(req), p.id, p.orderId, FailInput.parse(req.body));
  });
  app.post(`${P}/trips/:id/handover`, async (req) => trips.handover(ctx, actorOf(req), Id.parse(req.params).id, HandoverInput.parse(req.body)));
  app.post(`${P}/trips/:id/finish`, async (req) => trips.finishTrip(ctx, actorOf(req), Id.parse(req.params).id, FinishInput.parse(req.body)));
  app.post(`${P}/trips/:id/labor`, async (req) => trips.editLabor(ctx, actorOf(req), Id.parse(req.params).id, LaborEditInput.parse(req.body)));
  app.post(`${P}/trips/:id/costs`, async (req) => trips.addTripCost(ctx, actorOf(req), Id.parse(req.params).id, TripCostInput.parse(req.body)));
  app.get(`${P}/cod`, async (req) => trips.codStatus(ctx, actorOf(req)));
  app.post(`${P}/cod/remit`, async (req) => trips.remit(ctx, actorOf(req), RemitInput.parse(req.body)));

  // ---------- đối soát, chuyển trả người gửi
  app.get(`${P}/payouts`, async (req) => payouts.listPayouts(ctx, actorOf(req)));
  app.post(`${P}/payouts`, async (req) => payouts.createPayout(ctx, actorOf(req), PayoutInput.parse(req.body)));
  app.get(`${P}/payouts/:id`, async (req) => payouts.getPayout(ctx, actorOf(req), Id.parse(req.params).id));

  // Mã VietQR cho khách chuyển khoản đúng số tiền (tạo ngay trên máy, không cần mạng)
  app.get(`${P}/vietqr`, async (req) => {
    actorOf(req);
    const q = z.object({ amount: z.coerce.number().int().min(0).max(1_000_000_000), code: z.string().max(30).regex(/^[\w-]*$/).default('') }).parse(req.query);
    const s = shop.getShop(ctx);
    if (!s.bankBin || !s.bankAccountNo) return { payload: null };
    return { payload: buildVietQr({ bankBin: s.bankBin, accountNo: s.bankAccountNo, amountMinor: q.amount, content: q.code ? `Giao hang ${q.code}` : 'Giao hang' }), accountNo: s.bankAccountNo, accountName: s.bankAccountName };
  });

  // ---------- khách hàng
  app.get(`${P}/customers`, async (req) => customers.listCustomers(ctx, actorOf(req), z.object({ q: z.string().max(80).default('') }).parse(req.query).q));
  app.get(`${P}/customers/:id`, async (req) => customers.getCustomer(ctx, actorOf(req), Id.parse(req.params).id));
  app.post(`${P}/customers`, async (req) => customers.saveCustomer(ctx, actorOf(req), null, CustomerInput.parse(req.body)));
  app.put(`${P}/customers/:id`, async (req) => customers.saveCustomer(ctx, actorOf(req), Id.parse(req.params).id, CustomerInput.parse(req.body)));

  // ---------- thu chi, sổ quỹ, kiểm két
  app.get(`${P}/cash`, async (req) => cash.cashBook(ctx, actorOf(req), Day.parse(req.query).day ?? shop.shopDay(ctx)));
  app.post(`${P}/cash/entries`, async (req) => cash.addEntry(ctx, actorOf(req), CashEntryInput.parse(req.body)));
  app.delete(`${P}/cash/entries/:id`, async (req) => {
    cash.deleteEntry(ctx, actorOf(req), Id.parse(req.params).id);
    return { ok: true };
  });
  app.post(`${P}/cash/count`, async (req) => cash.countCash(ctx, actorOf(req), CashCountInput.parse(req.body)));

  // ---------- tiền công
  const Range = (q: unknown) => PeriodInput.parse(q);
  app.get(`${P}/payroll`, async (req) => {
    const r = Range(req.query);
    return payroll.payroll(ctx, actorOf(req), r.from, r.to);
  });
  app.post(`${P}/payroll/items`, async (req) => payroll.addItem(ctx, actorOf(req), PayrollItemInput.parse(req.body)));
  app.delete(`${P}/payroll/items/:id`, async (req) => {
    payroll.deleteItem(ctx, actorOf(req), Id.parse(req.params).id);
    return { ok: true };
  });
  app.get(`${P}/payroll/periods`, async (req) => payroll.listPeriods(ctx, actorOf(req)));
  app.post(`${P}/payroll/periods`, async (req) => {
    const r = Range(req.body);
    return payroll.closePeriod(ctx, actorOf(req), r.from, r.to);
  });
  app.post(`${P}/payroll/periods/:id/reopen`, async (req) => payroll.reopenPeriod(ctx, actorOf(req), Id.parse(req.params).id, ReopenInput.parse(req.body)));
  app.get(`${P}/staff-salaries`, async (req) => payroll.currentSalaries(ctx, actorOf(req)));
  app.get(`${P}/staff/:id/salary`, async (req) => payroll.getSalary(ctx, actorOf(req), Id.parse(req.params).id));
  app.put(`${P}/staff/:id/salary`, async (req) => payroll.saveSalary(ctx, actorOf(req), Id.parse(req.params).id, StaffSalaryInput.parse(req.body)));

  // ---------- báo cáo, xuất Excel
  app.get(`${P}/reports`, async (req) => {
    const r = Range(req.query);
    return reports.report(ctx, actorOf(req), r.from, r.to);
  });
  // ---------- Excel đơn hàng hằng ngày (Cài đặt > Sao lưu)
  app.get(`${P}/backup/orders-excel`, async (req) => ordersExcel.listOrdersExcel(ctx, actorOf(req)));
  app.put(`${P}/backup/orders-excel`, async (req) => ordersExcel.setOrdersExcelEnabled(ctx, actorOf(req), z.object({ enabled: z.boolean() }).parse(req.body).enabled));
  app.get(`${P}/backup/orders-excel/:name/download`, async (req, reply) => {
    const name = z.object({ name: z.string().max(80) }).parse(req.params).name;
    return xlsx(reply, name, ordersExcel.readOrdersExcel(ctx, actorOf(req), name));
  });
  app.get(`${P}/reports/export`, async (req, reply) => {
    const r = Range(req.query);
    return xlsx(reply, `bao-cao_${r.from}_${r.to}.xlsx`, await reports.reportXlsx(ctx, actorOf(req), r.from, r.to, reqLang(req)));
  });
  app.get(`${P}/payroll/export`, async (req, reply) => {
    const r = Range(req.query);
    return xlsx(reply, `tien-cong_${r.from}_${r.to}.xlsx`, await reports.payrollXlsx(ctx, actorOf(req), r.from, r.to, reqLang(req)));
  });

  // ---------- cập nhật tức thời cho các màn hình đang mở (bảng việc, lịch điều phối, danh sách đơn, kho)
  const streams = new Set<() => void>();
  app.addHook('onClose', async () => {
    for (const end of [...streams]) end();
  });
  app.get(`${P}/events`, async (req, reply) => {
    actorOf(req);
    reply.hijack();
    const res = reply.raw;
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.write('event: hello\ndata: {}\n\n');
    const onChange = (kind: string) => res.write(`event: change\ndata: ${JSON.stringify({ kind })}\n\n`);
    ctx.events.on('change', onChange);
    const ping = setInterval(() => res.write(': ping\n\n'), 25_000);
    const stop = () => {
      clearInterval(ping);
      ctx.events.off('change', onChange);
      streams.delete(end);
    };
    const end = () => {
      stop();
      res.end();
    };
    streams.add(end);
    req.raw.on('close', stop);
  });
}
