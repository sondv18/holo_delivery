// SPDX-License-Identifier: GPL-3.0-or-later
// Tổng quan và báo cáo kỳ (BR-25, BR-36, BR-41): số đơn đang xử lý; người xem được báo cáo thấy tỷ lệ giao thành công,
// thành công lần đầu, đúng hạn, thời gian giao, COD chưa đối soát, tiền tài xế đang giữ, doanh thu phí, lãi gộp,
// lãi tuyến, theo tài xế, lý do thất bại, công suất xe, theo người gửi, việc đang dở. Xuất Excel.
import { useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { Download, Printer } from 'lucide-react';
import {
  CLAIM_STATE_LABELS,
  CLAIM_STATES,
  FAIL_REASON_LABELS,
  OPEN_STATUSES,
  ORDER_STATUS_LABELS,
  PAY_METHOD_LABELS,
  PAY_METHODS,
  ROLE_LABELS,
  type ReportDto,
  type ShopDto,
  type StatusCounts,
} from '@delivery/shared';
import { api, download, errMsg } from '../lib/api.ts';
import { t, viDates } from '../lib/i18n.ts';
import { fmtDate, fmtNum, fmtVnd } from '../lib/format.ts';
import { toast, useApp } from '../lib/store.ts';
import { PeriodPicker, monthPeriod, type Period } from '../components/PeriodPicker.tsx';
import { Button, Card, Empty, Loading, PageHeader, cx } from '../components/ui.tsx';
import { OnboardingChecklist } from '../onboarding/index.ts';

const pct = (v: number | null) => (v === null ? '—' : `${fmtNum(v)}%`);
const hours = (min: number) => `${fmtNum(Math.round(min / 6) / 10)}h`;
function duration(min: number | null): string {
  if (min === null) return '—';
  if (min < 60) return t('{n} phút', { n: fmtNum(Math.round(min)) });
  if (min < 48 * 60) return t('{n} giờ', { n: fmtNum(Math.round(min / 6) / 10) });
  return t('{n} ngày', { n: fmtNum(Math.round(min / 144) / 10) });
}

export default function Dashboard() {
  const me = useApp((s) => s.me)!;
  const can = useApp((s) => s.can);
  const shop = useQuery({ queryKey: ['shop'], queryFn: () => api.get<ShopDto>('/shop') });
  const view = can('order.view');
  const counts = useQuery({ queryKey: ['order-counts'], queryFn: () => api.get<StatusCounts>('/orders/counts'), enabled: view });
  const c = counts.data;
  return (
    <div className="space-y-4">
      <PageHeader title={shop.data?.name ?? 'HOLO Delivery'} subtitle={`${me.fullName} · ${t(ROLE_LABELS[me.role])}`} />
      <OnboardingChecklist />
      {view && (
        <div className="grid min-h-16 grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8 print:hidden">
          {c && (
            <>
              {OPEN_STATUSES.map((s) => (
                <Link key={s} to="/orders" className="rounded-xl border border-slate-200 bg-white px-3 py-2 hover:border-brand-300">
                  <div className="truncate text-xs text-slate-500">{t(ORDER_STATUS_LABELS[s])}</div>
                  <div className="text-xl font-bold tabular">{c[s]}</div>
                </Link>
              ))}
              <Link to="/hub" className={cx('rounded-xl border px-3 py-2', c.unsorted ? 'border-amber-300 bg-amber-50 text-amber-800' : 'border-slate-200 bg-white')}>
                <div className="truncate text-xs">{t('Chưa phân tuyến')}</div>
                <div className="text-xl font-bold tabular">{c.unsorted}</div>
              </Link>
              <Link to="/orders" className={cx('rounded-xl border px-3 py-2', c.late ? 'border-red-300 bg-red-50 text-red-700' : 'border-slate-200 bg-white')}>
                <div className="truncate text-xs">{t('Trễ hạn')}</div>
                <div className="text-xl font-bold tabular">{c.late}</div>
              </Link>
            </>
          )}
        </div>
      )}
      {can('report.view') ? (
        <ReportSection />
      ) : (
        <Card title={t('Quy trình một đơn giao hàng')}>
          <ol className="list-decimal space-y-1 pl-5 text-sm text-slate-600">
            <li>{t('Nhận đơn: người gửi, người nhận, số kiện, trọng lượng, tiền thu hộ; in tem dán từng kiện.')}</li>
            <li>{t('Quét nhận hàng vào kho, phân tuyến.')}</li>
            <li>{t('Xếp chuyến: tài xế, xe; quét kiện lên xe rồi xuất phát.')}</li>
            <li>{t('Giao từng điểm: thành công thì thu tiền, thất bại ghi lý do và hẹn giao lại hoặc hoàn hàng.')}</li>
            <li>{t('Tài xế nộp tiền thu hộ; cuối kỳ đối soát, chuyển trả tiền cho người gửi.')}</li>
          </ol>
        </Card>
      )}
    </div>
  );
}

/** Khối báo cáo: chọn kỳ, In, Excel và các bảng số liệu. */
function ReportSection() {
  const [p, setP] = useState<Period>(monthPeriod);
  const q = useQuery({ queryKey: ['report', p.from, p.to], queryFn: () => api.get<ReportDto>(`/reports?from=${p.from}&to=${p.to}`) });
  const r = q.data;
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 print:hidden">
        <div data-tour="dashboard-period">
          <PeriodPicker value={p} onChange={setP} />
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => window.print()}>
            <Printer size={16} /> {t('In')}
          </Button>
          <Button data-tour="dashboard-export" variant="outline" onClick={() => void download(`/reports/export?from=${p.from}&to=${p.to}`, 'bao-cao.xlsx').catch((e) => toast(errMsg(e), 'error'))}>
            <Download size={16} /> {t('Excel')}
          </Button>
        </div>
      </div>
      <div className="mb-3 hidden text-sm print:block">
        {fmtDate(p.from)} → {fmtDate(p.to)}
      </div>
      <div data-tour="dashboard-kpi" className="mb-4">
        {q.error ? (
          <Empty title={errMsg(q.error)} />
        ) : !r ? (
          <>
            <Loading />
            {/* Giữ chỗ cho bước tour Lãi tuyến khi báo cáo còn đang tải */}
            <div data-tour="dashboard-routes" className="h-24" />
          </>
        ) : (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Tile label={t('Đơn nhận')} value={fmtNum(r.received)} sub={t('hủy {n}', { n: r.cancelled })} />
            <Tile label={t('Giao thành công')} value={fmtNum(r.delivered)} sub={t('hoàn {a} · thất lạc {b}', { a: r.returned, b: r.lost })} strong />
            <Tile label={t('Tỷ lệ giao thành công')} value={pct(r.successRate)} sub={t('trên đơn đã khép trong kỳ')} tone={r.successRate !== null && r.successRate < 90 ? 'amber' : undefined} />
            <Tile label={t('Thành công lần đầu')} value={pct(r.firstAttemptRate)} sub={t('{n} lần giao thất bại', { n: r.failedAttempts })} />
            <Tile label={t('Giao đúng hạn')} value={pct(r.onTimeRate)} sub={t('đơn có hạn giao')} />
            <Tile label={t('Thời gian giao trung bình')} value={duration(r.avgDeliverMin)} sub={t('từ kho: {d}', { d: duration(r.avgHubToDeliverMin) })} />
            <Tile label={t('COD chưa đối soát')} value={fmtVnd(r.codUnsettled)} sub={t('đã về quỹ, chưa chuyển trả người gửi')} link="/payouts" tone={r.codUnsettled > 0 ? 'amber' : undefined} />
            <Tile
              label={t('Tài xế đang giữ tiền')}
              value={fmtVnd(r.codHeld)}
              sub={r.expenseHeld ? t('chi phí chờ hoàn {n}', { n: fmtVnd(r.expenseHeld) }) : t('chưa nộp về quỹ')}
              link="/cod"
              tone={r.codHeld > 0 ? 'amber' : undefined}
            />
          </div>
        )}
      </div>
      {r && (
        <div className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-2">
            <Card title={t('Tiền')}>
              <dl className="space-y-1.5 text-sm tabular">
                <Line label={t('Doanh thu phí')} value={fmtVnd(r.feeRevenue)} />
                <Line label={t('Trong đó: phí hoàn')} value={fmtVnd(r.returnFees)} muted />
                <Line label={t('Trong đó: phụ phí')} value={fmtVnd(r.surcharge)} muted />
                <Line label={`− ${t('Giảm phí')}`} value={`−${fmtVnd(r.discount)}`} muted />
                <Line label={`− ${t('Bồi thường')}`} value={`−${fmtVnd(r.compensation)}`} muted />
                <Line label={`+ ${t('Đã trừ vào tiền công')}`} value={fmtVnd(r.deducted)} muted />
                <Line label={`− ${t('Tiền công theo đơn')}`} value={`−${fmtVnd(r.dropPay)}`} muted />
                <Line label={`− ${t('Giờ công')}`} value={`−${fmtVnd(r.laborCost)}`} muted />
                <Line label={`− ${t('Chi phí chuyến')}`} value={`−${fmtVnd(r.tripCosts)}`} muted />
                <div className="border-t border-slate-200 pt-1.5">
                  <Line label={t('Lãi gộp')} value={fmtVnd(r.grossProfit)} strong red={r.grossProfit < 0} />
                </div>
                <Line label={`+ ${t('Thu khác')}`} value={fmtVnd(r.cashIn)} muted />
                <Line label={`− ${t('Chi khác')}`} value={`−${fmtVnd(r.cashOut)}`} muted />
                <div className="border-t border-slate-200 pt-1.5">
                  <Line label={t('Lãi lỗ')} value={fmtVnd(r.profit)} strong red={r.profit < 0} />
                </div>
              </dl>
              <p className="mt-3 text-xs text-slate-500">
                {t('Thu chi khác không tính chuyển trả người gửi và chi phí chuyến đã ghi sổ.')}
                {r.newCustomers > 0 && ` ${t('Người gửi mới: {n}.', { n: r.newCustomers })}`}
              </p>
            </Card>
            <Card title={t('Tiền thu hộ (COD)')}>
              <dl className="space-y-1.5 text-sm tabular">
                <Line label={t('Thu được trong kỳ')} value={fmtVnd(r.codCollected)} />
                <Line label={t('Tài xế đang giữ')} value={fmtVnd(r.codHeld)} />
                <Line label={t('Chi phí chuyến tài xế ứng, chờ hoàn')} value={fmtVnd(r.expenseHeld)} muted />
                <Line label={t('Chờ chuyển trả người gửi')} value={fmtVnd(r.codUnsettled)} />
                <Line label={t('Đã chuyển trả trong kỳ')} value={fmtVnd(r.paidOut)} />
              </dl>
              <div className="mt-4 border-t border-slate-100 pt-3">
                <div className="mb-2 text-xs font-medium text-slate-500">{t('Theo cách thanh toán')}</div>
                <Bars rows={PAY_METHODS.map((m) => ({ label: t(PAY_METHOD_LABELS[m]), value: r.byMethod[m] }))} money />
              </div>
            </Card>
          </div>

          <Card title={t('Theo ngày')}>
            <DayBars data={r.byDay} from={r.from} to={r.to} />
          </Card>

          <div data-tour="dashboard-routes">
            <Card title={t('Lãi theo tuyến')}>
              <Table
                head={[t('Tuyến'), t('Đơn'), t('Thành công'), t('Hoàn'), t('Tỷ lệ'), t('Doanh thu phí'), t('Tiền công'), t('Chi phí chuyến'), t('Lãi')]}
                empty={t('Không có số liệu.')}
                rows={r.byRoute.map((x) => [
                  <span key="n" className="font-medium">
                    {x.name || t('Chưa phân tuyến')}
                  </span>,
                  x.orders,
                  x.delivered,
                  x.returned,
                  pct(x.successRate),
                  fmtVnd(x.fee),
                  fmtVnd(x.driverCost),
                  fmtVnd(x.tripCosts),
                  <b key="p" className={cx('font-semibold', x.profit < 0 && 'text-red-600')}>
                    {fmtVnd(x.profit)}
                  </b>,
                ])}
              />
              <p className="mt-2 text-xs text-slate-500">{t('Lãi tuyến = doanh thu phí của đơn khép theo tuyến − tiền công và chi phí các chuyến của tuyến.')}</p>
            </Card>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card title={t('Theo tài xế')} className="lg:col-span-2">
              <Table
                head={[t('Tài xế'), t('Chuyến'), t('Điểm giao'), t('Thành công'), t('Thất bại'), t('Tỷ lệ'), t('Thu hộ'), t('Giờ chạy')]}
                empty={t('Không có chuyến nào trong kỳ.')}
                rows={r.byDriver.map((x) => [
                  <span key="n" className="font-medium">
                    {x.name}
                  </span>,
                  x.trips,
                  x.stops,
                  x.delivered,
                  x.failed,
                  pct(x.successRate),
                  fmtVnd(x.cod),
                  hours(x.minutes),
                ])}
              />
            </Card>
            <Card title={t('Lý do giao thất bại')}>
              <Bars rows={r.failReasons.map((x) => ({ label: t(FAIL_REASON_LABELS[x.reason]), value: x.count }))} />
            </Card>
            <Card title={t('Việc đang dở')}>
              <ul className="divide-y divide-slate-100 text-sm tabular">
                {OPEN_STATUSES.map((s) => (
                  <li key={s} className="flex justify-between py-1.5">
                    <span>{t(ORDER_STATUS_LABELS[s])}</span>
                    <span className="font-semibold">{fmtNum(r.wip[s] ?? 0)}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-3 border-t border-slate-100 pt-2 text-xs text-slate-500">
                {t('Khiếu nại')}: {CLAIM_STATES.map((s) => `${t(CLAIM_STATE_LABELS[s])} ${r.claims[s]}`).join(' · ')}{' '}
                <Link to="/claims" className="text-brand-700 underline">
                  {t('Xem')}
                </Link>
              </div>
            </Card>
            <Card title={t('Công suất xe')} className="lg:col-span-2">
              <Table
                head={[t('Xe'), t('Chuyến'), t('Giờ chạy'), t('Công suất'), t('Km'), t('Nhiên liệu'), t('Lít thực / định mức'), t('Phí đường, gửi xe')]}
                empty={t('Chưa có xe nào.')}
                rows={r.byVehicle.map((v) => [
                  <span key="n" className="font-medium">
                    {v.name}
                    {v.plate && <span className="ml-1 text-xs text-slate-500">{v.plate}</span>}
                  </span>,
                  v.trips,
                  hours(v.minutes),
                  <span key="u" className="inline-flex items-center gap-1.5">
                    <span className="inline-block h-2 w-14 rounded-r bg-slate-100">
                      <span className="block h-2 rounded-r bg-brand-500" style={{ width: `${Math.min(100, v.utilization)}%` }} />
                    </span>
                    {v.utilization}%
                  </span>,
                  fmtNum(v.km),
                  fmtVnd(v.fuelCost),
                  <span key="f" className={cx(v.fuelNormLiters > 0 && v.fuelLiters > v.fuelNormLiters * 1.1 && 'font-semibold text-red-600')}>
                    {fmtNum(v.fuelLiters)} / {fmtNum(v.fuelNormLiters)}
                  </span>,
                  fmtVnd(v.otherCosts),
                ])}
              />
              <p className="mt-2 text-xs text-slate-500">{t('Công suất = giờ chạy các chuyến / (số ngày × giờ chạy mỗi ngày ở Cài đặt). Lít thực đỏ khi vượt định mức quá 10%.')}</p>
            </Card>
            <Card title={t('Theo người gửi')} className="lg:col-span-2">
              <div className="max-h-80 overflow-y-auto">
                <Table
                  head={[t('Người gửi'), t('Đơn'), t('Thành công'), t('Hoàn'), t('Thu hộ'), t('Phí')]}
                  empty={t('Không có số liệu.')}
                  rows={r.bySender.map((x) => [
                    <span key="n" className="font-medium">
                      {x.name}
                    </span>,
                    x.orders,
                    x.delivered,
                    <span key="r" className={cx(x.returned > 0 && 'text-amber-700')}>
                      {x.returned}
                    </span>,
                    fmtVnd(x.cod),
                    fmtVnd(x.fee),
                  ])}
                />
              </div>
            </Card>
            {r.cash.length > 0 && (
              <Card title={t('Thu chi khác theo nhóm')} className="lg:col-span-2">
                <dl className="grid gap-x-8 gap-y-1.5 text-sm tabular sm:grid-cols-2">
                  {r.cash.map((x) => (
                    <Line key={x.kind + x.category} label={`${x.kind === 'in' ? '+' : '−'} ${x.category}`} value={(x.kind === 'out' ? '−' : '') + fmtVnd(x.amount)} muted />
                  ))}
                </dl>
              </Card>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function Tile({ label, value, sub, strong, tone, link }: { label: string; value: string; sub?: string; strong?: boolean; tone?: 'red' | 'amber'; link?: string }) {
  const body = (
    <>
      <div className="text-xs text-slate-500">{label}</div>
      <div className={cx('mt-0.5 font-bold tabular', strong ? 'text-2xl text-brand-700' : 'text-xl text-slate-900', tone === 'red' && 'text-red-600', tone === 'amber' && 'text-amber-700')}>{value}</div>
      {sub && <div className="text-xs text-slate-500">{sub}</div>}
    </>
  );
  const cls = 'block rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm';
  return link ? (
    <Link to={link} className={cx(cls, 'hover:border-brand-300')}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

function Line({ label, value, strong, muted, red }: { label: string; value: string; strong?: boolean; muted?: boolean; red?: boolean }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className={muted ? 'text-slate-500' : 'text-slate-700'}>{label}</dt>
      <dd className={cx(strong ? 'text-base font-bold' : 'font-semibold', red && 'text-red-600')}>{value}</dd>
    </div>
  );
}

/** Bảng số liệu gọn: cột đầu căn trái, các cột sau căn phải. */
function Table({ head, rows, empty }: { head: string[]; rows: ReactNode[][]; empty: string }) {
  if (!rows.length) return <p className="text-sm text-slate-500">{empty}</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm tabular">
        <thead className="text-right text-xs text-slate-500">
          <tr>
            {head.map((h, i) => (
              <th key={h} className={cx('whitespace-nowrap py-1 pr-3', i === 0 && 'text-left')}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 text-right">
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((c, j) => (
                <td key={j} className={cx('whitespace-nowrap py-1.5 pr-3', j === 0 && 'text-left')}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Thanh ngang so sánh (một chuỗi, một màu). */
function Bars({ rows, money }: { rows: { label: string; value: number }[]; money?: boolean }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (!rows.length || rows.every((r) => !r.value)) return <p className="text-sm text-slate-500">{t('Không có số liệu.')}</p>;
  const fmt = money ? fmtVnd : fmtNum;
  return (
    <ul className="space-y-2 text-sm">
      {rows.map((r) => (
        <li key={r.label} title={`${r.label}: ${fmt(r.value)}`}>
          <div className="mb-0.5 flex justify-between gap-2">
            <span className="truncate">{r.label}</span>
            <span className="font-semibold tabular">{fmt(r.value)}</span>
          </div>
          <div className="h-2 rounded-r bg-slate-100">
            <div className="h-2 rounded-r bg-brand-500" style={{ width: `${(r.value / max) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Cột số đơn giao thành công (xanh) và thất bại (cam) theo ngày, có chú thích khi rê chuột. */
function DayBars({ data: raw, from, to }: { data: ReportDto['byDay']; from: string; to: string }) {
  const [hover, setHover] = useState<number | null>(null);
  if (!raw.length) return <p className="text-sm text-slate-500">{t('Không có số liệu.')}</p>;
  const days: string[] = [];
  for (let d = new Date(`${from}T00:00:00Z`); days.length <= 92 && d <= new Date(`${to}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 1)) days.push(d.toISOString().slice(0, 10));
  const byDay = new Map(raw.map((d) => [d.day, d]));
  const data = days.length <= 92 ? days.map((day) => byDay.get(day) ?? { day, received: 0, delivered: 0, failed: 0, fee: 0 }) : raw;
  const max = Math.max(1, ...data.map((d) => d.delivered + d.failed));
  const h = hover !== null ? data[hover]! : null;
  return (
    <div>
      <div className="mb-2 h-5 text-sm text-slate-600">
        {h
          ? `${viDates(h.day)} · ${t('nhận {a} · thành công {b} · thất bại {c} · phí {d}', { a: h.received, b: h.delivered, c: h.failed, d: fmtVnd(h.fee) })}`
          : t('Rê chuột vào cột để xem số liệu (xanh: giao thành công, cam: thất bại)')}
      </div>
      <div className="flex h-40 items-end gap-[2px] border-b border-slate-200" onMouseLeave={() => setHover(null)}>
        {data.map((d, i) => (
          <div key={d.day} className="flex h-full min-w-0 flex-1 cursor-default flex-col justify-end" onMouseEnter={() => setHover(i)}>
            {d.failed > 0 && <div className="mx-auto w-full max-w-10 rounded-t bg-amber-400" style={{ height: `${(d.failed / max) * 100}%` }} />}
            {d.delivered > 0 && (
              <div className={cx('mx-auto w-full max-w-10', d.failed ? '' : 'rounded-t', hover === i ? 'bg-brand-700' : 'bg-brand-500')} style={{ height: `${Math.max(2, (d.delivered / max) * 100)}%` }} />
            )}
          </div>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-xs text-slate-400">
        <span>{viDates(data[0]!.day)}</span>
        {data.length > 1 && <span>{viDates(data[data.length - 1]!.day)}</span>}
      </div>
    </div>
  );
}
