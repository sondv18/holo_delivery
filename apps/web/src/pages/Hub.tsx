// SPDX-License-Identifier: GPL-3.0-or-later
// Kho: quét nhận kiện vào kho (cân lại), quét nhận lại kiện tài xế mang về, phân tuyến đơn đã nhận đủ (BR-09, BR-10).
// Ô quét nhận cả máy quét mã vạch (gõ mã rồi Enter) lẫn gõ tay.
import { useRef, useState } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { PackageCheck, ScanLine } from 'lucide-react';
import { type OrderListItemDto, type RouteDto, type ScanResultDto } from '@delivery/shared';
import { api, errMsg } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { useApp } from '../lib/store.ts';
import { useAct } from '../lib/act.ts';
import { Badge, Button, Card, Empty, Input, PageHeader, Select, Tabs, cx } from '../components/ui.tsx';
import { StatusBadge, kg } from '../components/OrderBits.tsx';

type Action = 'receive' | 'return_hub';
interface Line {
  at: number;
  ok: boolean;
  text: string;
  r?: ScanResultDto;
}

export default function Hub() {
  const can = useApp((s) => s.can);
  const [action, setAction] = useState<Action>('receive');
  const [code, setCode] = useState('');
  const [weight, setWeight] = useState('');
  const [log, setLog] = useState<Line[]>([]);
  const ref = useRef<HTMLInputElement>(null);
  const waiting = useQuery({ queryKey: ['orders', 'hub-wait'], queryFn: () => api.get<OrderListItemDto[]>('/orders?filter=hub&limit=500') });
  const returning = useQuery({ queryKey: ['orders', 'hub-returning'], queryFn: () => api.get<OrderListItemDto[]>('/orders?filter=returning&limit=500') });
  const routes = useQuery({ queryKey: ['routes'], queryFn: () => api.get<RouteDto[]>('/routes') });
  const { busy, run } = useAct([['orders'], ['order-counts'], ['order']]);
  const [pick, setPick] = useState<Set<string>>(new Set());
  const [route, setRoute] = useState('');

  const scan = async () => {
    const c = code.trim();
    if (!c) return;
    setCode('');
    try {
      const r = await api.post<ScanResultDto>('/hub/scan', { action, code: c, weightG: weight ? Math.round(Number(weight.replace(',', '.')) * 1000) : 0 });
      setWeight('');
      setLog((l) => [{ at: Date.now(), ok: !r.repeat, text: `${r.parcelCode} · ${r.message}`, r }, ...l].slice(0, 50));
      void waiting.refetch();
      void returning.refetch();
    } catch (e) {
      setLog((l) => [{ at: Date.now(), ok: false, text: `${c} · ${errMsg(e)}` }, ...l].slice(0, 50));
    }
    ref.current?.focus();
  };
  const list = waiting.data ?? [];
  const unsorted = list.filter((o) => o.status === 'in_hub');
  const toggle = (id: string) => {
    const n = new Set(pick);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    setPick(n);
  };
  const sort = async () => {
    const r = await run('sort', () => api.post<{ sorted: number }>('/hub/sort', { orderIds: [...pick], routeId: route }), t('Đã phân tuyến'));
    if (r) setPick(new Set());
  };

  return (
    <div className="space-y-4">
      <PageHeader title={t('Kho, phân loại')} subtitle={t('Quét mã kiện để nhận vào kho hoặc nhận lại kiện tài xế mang về. Đơn nhận đủ kiện thì phân tuyến để xếp chuyến.')} />
      <div className="grid items-start gap-4 xl:grid-cols-2">
        <div data-tour="hub-scan">
          <Card title={t('Quét kiện')}>
            <Tabs
              value={action}
              onChange={setAction}
              items={[
                { id: 'receive', label: t('Nhận vào kho') },
                { id: 'return_hub', label: t('Nhận lại từ tài xế') },
              ]}
            />
            <form
              className="mt-3 flex flex-wrap gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void scan();
              }}
            >
              <div className="relative min-w-56 flex-1">
                <ScanLine size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <Input ref={ref} className="pl-9 font-mono" placeholder={t('Quét hoặc gõ mã kiện')} value={code} onChange={(e) => setCode(e.target.value)} autoFocus />
              </div>
              {action === 'receive' && <Input className="w-32" inputMode="decimal" placeholder={t('Cân lại (kg)')} value={weight} onChange={(e) => setWeight(e.target.value)} />}
              <Button type="submit" disabled={!code.trim() || !can('hub.scan')}>
                {t('Quét')}
              </Button>
            </form>
            <ul className="mt-3 max-h-80 space-y-1 overflow-y-auto text-sm">
              {log.map((l) => (
                <li key={l.at} className={cx('rounded px-2 py-1', l.ok ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-800')}>
                  {l.text}
                  {l.r && (
                    <span className="ml-2 text-xs">
                      ({l.r.done}/{l.r.total}){l.r.routeName && ` · ${l.r.routeName}`}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </Card>
        </div>

        <div data-tour="hub-sort">
          <Card title={t('Chờ phân tuyến ({n})', { n: unsorted.length })}>
            {unsorted.length === 0 ? (
              <Empty icon={<PackageCheck size={28} />} title={t('Không có đơn chờ phân tuyến')} />
            ) : (
              <>
                <div className="mb-2 flex flex-wrap gap-2">
                  <Select className="w-48" value={route} onChange={(e) => setRoute(e.target.value)}>
                    <option value="">{t('Chọn tuyến')}</option>
                    {(routes.data ?? [])
                      .filter((r) => r.active)
                      .map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name}
                        </option>
                      ))}
                  </Select>
                  <Button disabled={!route || !pick.size} loading={busy === 'sort'} onClick={() => void sort()}>
                    {t('Phân tuyến {n} đơn', { n: pick.size })}
                  </Button>
                  <Button variant="ghost" onClick={() => setPick(new Set(pick.size === unsorted.length ? [] : unsorted.map((o) => o.id)))}>
                    {pick.size === unsorted.length ? t('Bỏ chọn') : t('Chọn hết')}
                  </Button>
                </div>
                <table className="w-full text-sm">
                  <tbody>
                    {unsorted.map((o) => (
                      <tr key={o.id} className="border-t border-slate-100">
                        <td className="py-1.5 pr-2">
                          <input type="checkbox" checked={pick.has(o.id)} onChange={() => toggle(o.id)} aria-label={o.code} />
                        </td>
                        <td className="py-1.5 pr-2">
                          <Link to={`/orders/${o.id}`} className="font-semibold text-brand-700 hover:underline">
                            {o.code}
                          </Link>
                        </td>
                        <td className="py-1.5 pr-2">
                          <div className="line-clamp-1">{o.receiverAddress}</div>
                        </td>
                        <td className="py-1.5 pr-2 whitespace-nowrap">{o.routeName ? <Badge>{o.routeName}</Badge> : '—'}</td>
                        <td className="py-1.5 text-right whitespace-nowrap">
                          {o.parcels} · {kg(o.chargeG)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}
          </Card>
        </div>
      </div>

      <div data-tour="hub-returning">
        <Card title={t('Hàng hoàn về kho ({n})', { n: returning.data?.length ?? 0 })}>
          {!returning.data?.length ? (
            <p className="text-sm text-slate-500">{t('Không có đơn hoàn nào đang chờ.')}</p>
          ) : (
            <table className="w-full text-sm">
              <tbody>
                {returning.data.map((o) => (
                  <tr key={o.id} className="border-t border-slate-100 first:border-0">
                    <td className="py-1.5 pr-2">
                      <Link to={`/orders/${o.id}`} className="font-semibold text-brand-700 hover:underline">
                        {o.code}
                      </Link>
                    </td>
                    <td className="py-1.5 pr-2">
                      {o.senderName} <span className="text-xs text-slate-500">{o.senderPhone}</span>
                    </td>
                    <td className="py-1.5 pr-2">
                      <StatusBadge status={o.status} />
                    </td>
                    <td className="py-1.5 text-right">{o.parcels}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      </div>
    </div>
  );
}
