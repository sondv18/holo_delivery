// SPDX-License-Identifier: GPL-3.0-or-later
// Danh sách vận đơn: lọc theo nhóm trạng thái, tuyến; tìm theo mã đơn, mã kiện, người gửi, người nhận, số điện thoại, địa chỉ.
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { FileSpreadsheet, Package, Plus, Search } from 'lucide-react';
import { ORDER_FILTERS, ORDER_FILTER_LABELS, type OrderFilter, type OrderListItemDto, type RouteDto, type StatusCounts } from '@delivery/shared';
import { api, download, errMsg } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { fmtDateTime, fmtVnd } from '../lib/format.ts';
import { toast, useApp } from '../lib/store.ts';
import { Button, Card, Empty, Input, Loading, PageHeader, Select, cx } from '../components/ui.tsx';
import { StatusBadge, kg } from '../components/OrderBits.tsx';

export function useDebounced<T>(v: T, ms = 300): T {
  const [d, setD] = useState(v);
  useEffect(() => {
    const h = setTimeout(() => setD(v), ms);
    return () => clearTimeout(h);
  }, [v, ms]);
  return d;
}

export default function Orders() {
  const can = useApp((s) => s.can);
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();
  const filter = (ORDER_FILTERS as readonly string[]).includes(sp.get('f') ?? '') ? (sp.get('f') as OrderFilter) : 'open';
  const [q, setQ] = useState('');
  const [route, setRoute] = useState('');
  const dq = useDebounced(q.trim());
  const params = new URLSearchParams({ filter, q: dq, ...(route ? { routeId: route } : {}) }).toString();
  const list = useQuery({ queryKey: ['orders', params], queryFn: () => api.get<OrderListItemDto[]>(`/orders?${params}`) });
  const counts = useQuery({ queryKey: ['order-counts'], queryFn: () => api.get<StatusCounts>('/orders/counts') });
  const routes = useQuery({ queryKey: ['routes'], queryFn: () => api.get<RouteDto[]>('/routes') });
  const c = counts.data;
  const countOf: Partial<Record<OrderFilter, number>> = c
    ? { open: c.new + c.in_hub + c.sorted + c.out + c.failed + c.returning, new: c.new, hub: c.in_hub + c.sorted, out: c.out, failed: c.failed, returning: c.returning, late: c.late }
    : {};

  return (
    <div className="space-y-4">
      <PageHeader
        title={t('Vận đơn')}
        subtitle={t('Tìm theo mã đơn, mã kiện, người gửi, người nhận, số điện thoại, địa chỉ')}
        actions={
          <>
            {can('report.view') && (
              <Button variant="secondary" onClick={() => void download(`/orders/export?${params}`, 'van-don.xlsx').catch((e) => toast(errMsg(e), 'error'))}>
                <FileSpreadsheet size={16} /> {t('Xuất Excel')}
              </Button>
            )}
            {can('order.create') && (
              <Button data-tour="orders-new" onClick={() => nav('/orders/new')}>
                <Plus size={16} /> {t('Nhận đơn')}
              </Button>
            )}
          </>
        }
      />
      <div data-tour="orders-filters" className="flex flex-wrap gap-1.5">
        {ORDER_FILTERS.map((f) => (
          <button
            key={f}
            onClick={() => setSp(f === 'open' ? {} : { f }, { replace: true })}
            className={cx(
              'rounded-full border px-3 py-1 text-sm',
              filter === f ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-200 bg-white text-slate-700 hover:border-brand-300',
              (f === 'late' || f === 'failed') && filter !== f && (countOf[f] ?? 0) > 0 && 'border-red-300 text-red-700',
            )}
          >
            {t(ORDER_FILTER_LABELS[f])}
            {countOf[f] !== undefined && <span className="ml-1.5 opacity-75">{countOf[f]}</span>}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <div data-tour="orders-search" className="relative min-w-64 flex-1">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <Input className="pl-9" placeholder={t('Mã đơn, mã kiện, tên, số điện thoại, địa chỉ…')} value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
        </div>
        <Select className="w-48" value={route} onChange={(e) => setRoute(e.target.value)}>
          <option value="">{t('Mọi tuyến')}</option>
          {(routes.data ?? []).map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </Select>
      </div>
      <div data-tour="orders-list">
        <Card>
          {list.isLoading ? (
            <Loading />
          ) : !list.data?.length ? (
            <Empty icon={<Package size={28} />} title={t('Không có đơn nào')}>
              {can('order.create') && filter === 'open' && !dq && t('Bấm Nhận đơn khi người gửi mang hàng tới hoặc gọi tới lấy hàng.')}
            </Empty>
          ) : (
            <OrderTable rows={list.data} />
          )}
        </Card>
      </div>
    </div>
  );
}

/** Danh sách vận đơn: khung đủ rộng thì hiện bảng, hẹp (cửa sổ nhỏ, điện thoại, có menu dọc) thì hiện thẻ. */
export function OrderTable({ rows, compact }: { rows: OrderListItemDto[]; compact?: boolean }) {
  return (
    <div className="@container">
      <ul className="divide-y divide-slate-100 @4xl:hidden" data-testid="order-cards">
        {rows.map((o) => (
          <li key={o.id} className="py-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <Link to={`/orders/${o.id}`} className="font-semibold text-brand-700 hover:underline">
                  {o.code}
                </Link>
                <span className="ml-2 text-xs text-slate-400">{fmtDateTime(o.createdAt)}</span>
              </div>
              <StatusBadge status={o.status} late={o.late} />
            </div>
            <div className="mt-1 text-sm">
              {o.receiverName} <span className="text-xs text-slate-500">{o.receiverPhone}</span>
            </div>
            <div className="truncate text-xs text-slate-500" title={o.receiverAddress}>
              {o.receiverAddress}
            </div>
            <div className="mt-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-xs text-slate-500">
              <span>
                {!compact && o.senderName ? `${o.senderName} · ` : ''}
                {o.routeName || <span className="text-amber-700">{t('Chưa phân tuyến')}</span>} · {o.parcels} · {kg(o.chargeG)}
                {o.tripCode && (
                  <>
                    {' · '}
                    <Link to={`/trips/${o.tripId}`} className="text-brand-700 hover:underline">
                      {o.tripCode}
                    </Link>
                    {o.driverName ? ` ${o.driverName}` : ''}
                  </>
                )}
                {o.attempts > 0 && o.status !== 'delivered' ? ` · ${t('Đã giao {n} lần', { n: o.attempts })}` : ''}
              </span>
              <span className="whitespace-nowrap text-slate-700">
                {o.cod ? `${t('Thu hộ')} ${fmtVnd(o.cod)} · ` : ''}
                {t('Phí')} {fmtVnd(o.feeTotal)}
                {o.settled && <span className="ml-1 text-emerald-700">{t('Đã đối soát')}</span>}
              </span>
            </div>
          </li>
        ))}
      </ul>
      <div className="hidden overflow-x-auto @4xl:block">
      <table className="w-full text-sm">
        <thead className="text-left text-xs text-slate-500">
          <tr>
            <th className="py-1 pr-3">{t('Mã đơn')}</th>
            {!compact && <th className="py-1 pr-3">{t('Người gửi')}</th>}
            <th className="py-1 pr-3">{t('Người nhận')}</th>
            <th className="py-1 pr-3">{t('Tuyến')}</th>
            <th className="py-1 pr-3">{t('Kiện')}</th>
            <th className="py-1 pr-3">{t('Trạng thái')}</th>
            <th className="py-1 pr-3">{t('Chuyến')}</th>
            <th className="py-1 pr-3 text-right">{t('Thu hộ')}</th>
            <th className="py-1 text-right">{t('Phí')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((o) => (
            <tr key={o.id} className="border-t border-slate-100 hover:bg-slate-50">
              <td className="py-2 pr-3 whitespace-nowrap">
                <Link to={`/orders/${o.id}`} className="font-semibold text-brand-700 hover:underline">
                  {o.code}
                </Link>
                <div className="text-xs text-slate-400">{fmtDateTime(o.createdAt)}</div>
              </td>
              {!compact && (
                <td className="py-2 pr-3">
                  <div>{o.senderName || '—'}</div>
                  <div className="text-xs text-slate-500">{o.senderPhone}</div>
                </td>
              )}
              <td className="max-w-72 py-2 pr-3">
                <div>
                  {o.receiverName} <span className="text-xs text-slate-500">{o.receiverPhone}</span>
                </div>
                <div className="line-clamp-1 text-xs text-slate-500" title={o.receiverAddress}>
                  {o.receiverAddress}
                </div>
              </td>
              <td className="py-2 pr-3 whitespace-nowrap">{o.routeName || <span className="text-amber-700">{t('Chưa phân tuyến')}</span>}</td>
              <td className="py-2 pr-3 whitespace-nowrap">
                {o.parcels} · {kg(o.chargeG)}
              </td>
              <td className="py-2 pr-3">
                <StatusBadge status={o.status} late={o.late} />
                {o.attempts > 0 && o.status !== 'delivered' && <div className="text-xs text-slate-500">{t('Đã giao {n} lần', { n: o.attempts })}</div>}
              </td>
              <td className="py-2 pr-3 whitespace-nowrap">
                {o.tripCode ? (
                  <Link to={`/trips/${o.tripId}`} className="text-brand-700 hover:underline">
                    {o.tripCode}
                  </Link>
                ) : (
                  '—'
                )}
                {o.driverName && <div className="text-xs text-slate-500">{o.driverName}</div>}
              </td>
              <td className="py-2 pr-3 text-right">{o.cod ? fmtVnd(o.cod) : '—'}</td>
              <td className="py-2 text-right">
                {fmtVnd(o.feeTotal)}
                {o.settled && <div className="text-xs text-emerald-700">{t('Đã đối soát')}</div>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </div>
  );
}
