// SPDX-License-Identifier: GPL-3.0-or-later
// Chuyến giao theo ngày: lập chuyến (gợi ý tài xế rảnh, quen tuyến; xe rảnh, nhỏ nhất), xếp đơn chờ giao lên chuyến (BR-11, BR-30, BR-31).
// Tài xế chỉ thấy chuyến của mình.
import { useState } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Plus, Truck } from 'lucide-react';
import { type DriverSuggestionDto, type RouteDto, type ShopDto, type TripBoardDto, type TripResultDto, type VehicleSuggestionDto } from '@delivery/shared';
import { api } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { fmtVnd, todayIso } from '../lib/format.ts';
import { toast, useApp } from '../lib/store.ts';
import { useAct } from '../lib/act.ts';
import { newKey } from '../lib/live.ts';
import { Badge, Button, Card, DateTimeInput, Empty, Field, Input, Loading, Modal, PageHeader, Select, Textarea } from '../components/ui.tsx';
import { TripBadge, hhmm, kg } from '../components/OrderBits.tsx';

const shiftDay = (d: string, n: number) => {
  const x = new Date(`${d}T12:00:00`);
  x.setDate(x.getDate() + n);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
};

export default function Trips() {
  const can = useApp((s) => s.can);
  const manage = can('dispatch.manage');
  const [day, setDay] = useState(todayIso);
  const q = useQuery({ queryKey: ['trips', day], queryFn: () => api.get<TripBoardDto>(`/trips?from=${day}&to=${day}`) });
  const [create, setCreate] = useState(false);
  const [pick, setPick] = useState<Set<string>>(new Set());
  const [target, setTarget] = useState('');
  const [routeFilter, setRouteFilter] = useState('');
  const { busy, run } = useAct([['trips'], ['trip'], ['orders']]);
  const b = q.data;
  const planned = (b?.trips ?? []).filter((x) => x.status === 'planned');
  const waiting = (b?.waiting ?? []).filter((o) => !routeFilter || o.routeId === routeFilter);
  const routeNames = [...new Map((b?.waiting ?? []).filter((o) => o.routeId).map((o) => [o.routeId!, o.routeName])).entries()];
  const toggle = (id: string) => {
    const n = new Set(pick);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    setPick(n);
  };
  const addStops = async () => {
    const r = await run('stops', () => api.post<TripResultDto>(`/trips/${target}/stops`, { orderIds: [...pick] }), t('Đã xếp {n} đơn lên chuyến', { n: pick.size }));
    if (r) {
      for (const w of r.warnings) toast(w, 'info');
      setPick(new Set());
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title={manage ? t('Chuyến giao') : t('Chuyến của tôi')}
        subtitle={manage ? t('Lập chuyến cho tài xế, xếp đơn đã phân tuyến lên chuyến. Tài xế quét kiện lên xe rồi mới xuất phát được.') : t('Mở chuyến để quét kiện lên xe, báo giao thành công hoặc thất bại.')}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div data-tour="trips-day" className="flex items-center gap-1">
              <Button variant="ghost" size="sm" onClick={() => setDay(shiftDay(day, -1))} title={t('Hôm trước')}>
                <ChevronLeft size={16} />
              </Button>
              <Input type="date" className="w-40" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} />
              <Button variant="ghost" size="sm" onClick={() => setDay(shiftDay(day, 1))} title={t('Hôm sau')}>
                <ChevronRight size={16} />
              </Button>
            </div>
            {manage && (
              <Button data-tour="trips-new" onClick={() => setCreate(true)}>
                <Plus size={16} /> {t('Lập chuyến')}
              </Button>
            )}
          </div>
        }
      />
      {!b ? (
        <Loading />
      ) : (
        <div className="grid items-start gap-4 xl:grid-cols-5">
          <div data-tour="trips-list" className="space-y-3 xl:col-span-3">
            {b.trips.length === 0 ? (
              <Card>
                <Empty icon={<Truck size={28} />} title={t('Chưa có chuyến nào trong ngày')} />
              </Card>
            ) : (
              b.trips.map((x) => (
                <Link key={x.id} to={`/trips/${x.id}`} className="block rounded-xl border border-slate-200 bg-white p-3 shadow-sm hover:border-brand-300">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-brand-700">{x.code}</span>
                    <TripBadge status={x.status} late={x.late} />
                    <span className="text-sm text-slate-600">
                      {hhmm(x.startAt)}–{hhmm(x.endAt)}
                    </span>
                    {x.routeName && <Badge>{x.routeName}</Badge>}
                    <span className="ml-auto text-sm">
                      {x.driverName}
                      {x.vehicleName && <span className="text-slate-500"> · {x.vehicleName}</span>}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap gap-x-4 text-xs text-slate-500">
                    <span>{t('{n} đơn', { n: x.stops.filter((s) => s.state !== 'removed' && s.state !== 'handed_over').length })}</span>
                    <span>{kg(x.weightG)}</span>
                    {x.delivered > 0 && <span className="text-emerald-700">{t('Giao xong {n}', { n: x.delivered })}</span>}
                    {x.failed > 0 && <span className="text-red-700">{t('Thất bại {n}', { n: x.failed })}</span>}
                    {x.cashCollected > 0 && <span>{t('Đã thu {money}', { money: fmtVnd(x.cashCollected) })}</span>}
                  </div>
                </Link>
              ))
            )}
          </div>
          {manage && (
            <div data-tour="trips-waiting" className="xl:col-span-2">
              <Card title={t('Đơn chờ xếp chuyến ({n})', { n: b.waiting.length })}>
                {b.waiting.length === 0 ? (
                  <p className="text-sm text-slate-500">{t('Không có đơn nào trong kho chờ giao.')}</p>
                ) : (
                  <>
                    <div className="mb-2 flex flex-wrap gap-2">
                      <Select className="w-40" value={routeFilter} onChange={(e) => setRouteFilter(e.target.value)}>
                        <option value="">{t('Mọi tuyến')}</option>
                        {routeNames.map(([id, name]) => (
                          <option key={id} value={id}>
                            {name}
                          </option>
                        ))}
                      </Select>
                      <Select className="w-44" value={target} onChange={(e) => setTarget(e.target.value)}>
                        <option value="">{t('Chọn chuyến')}</option>
                        {planned.map((x) => (
                          <option key={x.id} value={x.id}>
                            {x.code} · {x.driverName}
                          </option>
                        ))}
                      </Select>
                      <Button disabled={!target || !pick.size} loading={busy === 'stops'} onClick={() => void addStops()}>
                        {t('Xếp {n} đơn', { n: pick.size })}
                      </Button>
                    </div>
                    <table className="w-full text-sm">
                      <tbody>
                        {waiting.map((o) => (
                          <tr key={o.id} className="border-t border-slate-100">
                            <td className="py-1.5 pr-2">
                              <input type="checkbox" checked={pick.has(o.id)} onChange={() => toggle(o.id)} aria-label={o.code} />
                            </td>
                            <td className="py-1.5 pr-2">
                              <Link to={`/orders/${o.id}`} className="font-semibold text-brand-700 hover:underline">
                                {o.code}
                              </Link>
                              {o.express && <Badge color="amber" className="ml-1">{t('Nhanh')}</Badge>}
                              {o.late && <Badge color="red" className="ml-1">{t('Trễ hạn')}</Badge>}
                              <div className="line-clamp-1 text-xs text-slate-500">{o.receiverAddress}</div>
                            </td>
                            <td className="py-1.5 pr-2 text-xs whitespace-nowrap">{o.routeName || t('Chưa phân tuyến')}</td>
                            <td className="py-1.5 text-right text-xs whitespace-nowrap">{kg(o.chargeG)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </>
                )}
              </Card>
            </div>
          )}
        </div>
      )}
      {create && <TripForm day={day} onClose={() => setCreate(false)} />}
    </div>
  );
}

function TripForm({ day, onClose }: { day: string; onClose: () => void }) {
  const shop = useQuery({ queryKey: ['shop'], queryFn: () => api.get<ShopDto>('/shop') });
  const routes = useQuery({ queryKey: ['routes'], queryFn: () => api.get<RouteDto[]>('/routes') });
  const [key] = useState(newKey);
  const [startAt, setStartAt] = useState<number | null>(() => {
    const d = new Date(`${day}T08:00:00`);
    const now = Date.now();
    return day === todayIso() && d.getTime() < now ? Math.ceil(now / 900_000) * 900_000 : d.getTime();
  });
  const [hours, setHours] = useState<number | null>(null);
  const [routeId, setRouteId] = useState('');
  const [driver, setDriver] = useState('');
  const [vehicle, setVehicle] = useState('');
  const [note, setNote] = useState('');
  const h = hours ?? (shop.data?.tripMinutes ?? 240) / 60;
  const endAt = startAt ? startAt + Math.round(h * 3_600_000) : null;
  const qs = startAt && endAt ? `startAt=${startAt}&endAt=${endAt}${routeId ? `&routeId=${routeId}` : ''}` : '';
  const drivers = useQuery({ queryKey: ['suggest', qs], queryFn: () => api.get<DriverSuggestionDto[]>(`/trips/suggest?${qs}`), enabled: !!qs });
  const vehicles = useQuery({ queryKey: ['suggest-vehicles', qs], queryFn: () => api.get<VehicleSuggestionDto[]>(`/trips/vehicles?${qs}`), enabled: !!qs });
  const { busy, run } = useAct([['trips']]);
  const save = async () => {
    const r = await run('save', () => api.post<TripResultDto>('/trips', { clientKey: key, startAt, endAt, routeId: routeId || null, driverStaffId: driver, vehicleId: vehicle || null, note }), t('Đã lập chuyến'));
    if (r) {
      for (const w of r.warnings) toast(w, 'info');
      onClose();
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={t('Lập chuyến giao')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('Đóng')}
          </Button>
          <Button loading={busy === 'save'} disabled={!startAt || !driver} onClick={() => void save()}>
            {t('Lập chuyến')}
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('Xuất phát lúc')}>
          <DateTimeInput value={startAt} onChange={setStartAt} defaultTime="08:00" />
        </Field>
        <Field label={t('Dự kiến (giờ)')}>
          <Input type="number" min={0.5} max={14} step={0.5} value={h} onChange={(e) => setHours(Math.max(0.5, Math.min(14, Number(e.target.value) || 0)))} />
        </Field>
        <Field label={t('Tuyến')} className="sm:col-span-2">
          <Select value={routeId} onChange={(e) => setRouteId(e.target.value)}>
            <option value="">{t('Nhiều tuyến')}</option>
            {(routes.data ?? [])
              .filter((r) => r.active)
              .map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
          </Select>
        </Field>
        <Field label={t('Tài xế')} hint={t('Xếp theo: rảnh, quen tuyến, ít việc trong ngày')}>
          <Select value={driver} onChange={(e) => setDriver(e.target.value)}>
            <option value="">{t('Chọn tài xế')}</option>
            {(drivers.data ?? []).map((d) => (
              <option key={d.staffId} value={d.staffId} disabled={!d.free}>
                {d.name}
                {!d.free ? ` · ${t('bận {code}', { code: d.conflict?.tripCode ?? '' })}` : d.routeMatch ? '' : ` · ${t('chưa quen tuyến')}`}
                {d.tripsThatDay ? ` · ${t('{n} chuyến', { n: d.tripsThatDay })}` : ''}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('Xe')}>
          <Select value={vehicle} onChange={(e) => setVehicle(e.target.value)}>
            <option value="">{t('Xe riêng của tài xế')}</option>
            {(vehicles.data ?? []).map((v) => (
              <option key={v.vehicleId} value={v.vehicleId} disabled={!v.free}>
                {v.name}
                {v.plate ? ` (${v.plate})` : ''} · {t('{n} kg', { n: v.payloadKg })}
                {!v.free ? ` · ${t('bận {code}', { code: v.conflict?.tripCode ?? '' })}` : ''}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('Ghi chú')} className="sm:col-span-2">
          <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}
