// SPDX-License-Identifier: GPL-3.0-or-later
// Chi tiết chuyến giao, dùng được trên điện thoại của tài xế: quét kiện lên xe (BR-11), xuất phát khi đủ kiện (BR-12),
// giao thành công thu đúng tiền và chụp bằng chứng (BR-13, BR-14), thất bại có lý do (BR-15), bàn giao cho tài xế khác (BR-17),
// chi phí chuyến (BR-41), kết thúc chuyến quét kiện mang về (BR-16), giờ công (BR-34).
import { useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Camera, CheckCircle2, Flag, Phone, Play, ScanLine, XCircle } from 'lucide-react';
import {
  FAIL_REASONS,
  FAIL_REASON_LABELS,
  INSPECT_LABELS,
  PAY_METHODS,
  PAY_METHOD_LABELS,
  STOP_STATE_LABELS,
  TIME_SLOT_LABELS,
  TRIP_COST_KINDS,
  TRIP_COST_LABELS,
  type FailReason,
  type PayMethod,
  type ShopDto,
  type StopDto,
  type TripBoardDto,
  type TripCostKind,
  type TripDto,
  type TripResultDto,
} from '@delivery/shared';
import { api, errMsg } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { fmtDateTime, fmtVnd } from '../lib/format.ts';
import { toast, useApp } from '../lib/store.ts';
import { useAct } from '../lib/act.ts';
import { newKey } from '../lib/live.ts';
import { shrinkImage } from '../lib/image.ts';
import { Badge, Button, Card, DateTimeInput, Field, Input, Loading, Modal, PageHeader, Select, Textarea, cx } from '../components/ui.tsx';
import { TripBadge, hhmm, kg } from '../components/OrderBits.tsx';

type Dlg = { kind: 'deliver' | 'fail'; stop: StopDto } | { kind: 'finish' | 'cost' | 'handover' | 'cancel' | 'labor' } | null;

export default function TripDetail() {
  const { id = '' } = useParams();
  const can = useApp((s) => s.can);
  const q = useQuery({ queryKey: ['trip', id], queryFn: () => api.get<TripDto>(`/trips/${id}`) });
  const { busy, run } = useAct([['trip', id], ['trips'], ['orders'], ['order']]);
  const [code, setCode] = useState('');
  const [dlg, setDlg] = useState<Dlg>(null);
  const ref = useRef<HTMLInputElement>(null);
  if (!q.data) return <Loading />;
  const x = q.data;
  const work = can('trip.work');
  const manage = can('dispatch.manage');
  const live = x.stops.filter((s) => s.state !== 'removed' && s.state !== 'handed_over');
  const parcels = live.flatMap((s) => s.parcels);
  const loaded = parcels.filter((p) => p.loaded).length;

  const load = async () => {
    const c = code.trim();
    if (!c) return;
    setCode('');
    try {
      const r = await api.post<TripResultDto>(`/trips/${id}/load`, { code: c });
      for (const w of r.warnings) toast(w, 'info');
      void q.refetch();
    } catch (e) {
      toast(errMsg(e), 'error');
    }
    ref.current?.focus();
  };

  return (
    <div className="space-y-4">
      <PageHeader
        back={<Link to="/trips">← {t('Chuyến giao')}</Link>}
        title={
          <span className="flex flex-wrap items-center gap-2">
            {x.code} <TripBadge status={x.status} late={x.late} />
          </span>
        }
        subtitle={`${fmtDateTime(x.startAt)}–${hhmm(x.endAt)} · ${x.driverName}${x.vehicleName ? ` · ${x.vehicleName}${x.vehiclePlate ? ` (${x.vehiclePlate})` : ''}` : ''}${x.routeName ? ` · ${x.routeName}` : ''}`}
        actions={
          <div data-tour="trip-actions" className="flex flex-wrap gap-2">
            {work && x.status === 'planned' && (
              <Button loading={busy === 'start'} disabled={!live.length || loaded < parcels.length} onClick={() => void run('start', () => api.post(`/trips/${id}/start`, {}), t('Đã xuất phát'))}>
                <Play size={16} /> {t('Xuất phát')}
              </Button>
            )}
            {work && x.status === 'in_progress' && (
              <Button onClick={() => setDlg({ kind: 'finish' })}>
                <Flag size={16} /> {t('Kết thúc chuyến')}
              </Button>
            )}
            {work && (x.status === 'in_progress' || x.status === 'done') && (
              <Button variant="outline" onClick={() => setDlg({ kind: 'cost' })}>
                {t('Chi phí')}
              </Button>
            )}
            {manage && x.status === 'in_progress' && (
              <Button variant="outline" onClick={() => setDlg({ kind: 'handover' })}>
                {t('Bàn giao tài xế khác')}
              </Button>
            )}
            {manage && x.status === 'done' && (
              <Button variant="outline" onClick={() => setDlg({ kind: 'labor' })}>
                {t('Sửa giờ công')}
              </Button>
            )}
            {manage && x.status === 'planned' && (
              <Button variant="danger" onClick={() => setDlg({ kind: 'cancel' })}>
                {t('Hủy chuyến')}
              </Button>
            )}
          </div>
        }
      />

      <div className="grid gap-3 sm:grid-cols-4">
        <Stat label={t('Đơn')} value={`${live.length}`} />
        <Stat label={t('Hàng')} value={`${kg(x.weightG)}${x.payloadKg ? ` / ${x.payloadKg} kg` : ''}`} warn={!!x.payloadKg && x.weightG > x.payloadKg * 1000} />
        <Stat label={t('Giao xong / thất bại')} value={`${x.delivered} / ${x.failed}`} />
        <Stat label={t('Tiền mặt đã thu')} value={fmtVnd(x.cashCollected)} />
      </div>

      {x.status === 'planned' && work && (
        <div data-tour="trip-load">
          <Card title={t('Quét kiện lên xe ({done}/{total})', { done: loaded, total: parcels.length })}>
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void load();
              }}
            >
              <div className="relative flex-1">
                <ScanLine size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <Input ref={ref} className="pl-9 font-mono" placeholder={t('Quét hoặc gõ mã kiện')} value={code} onChange={(e) => setCode(e.target.value)} />
              </div>
              <Button type="submit" disabled={!code.trim()}>
                {t('Quét')}
              </Button>
            </form>
            <p className="mt-2 text-xs text-slate-500">{t('Quét đủ mọi kiện của các đơn trên chuyến mới xuất phát được.')}</p>
          </Card>
        </div>
      )}

      <div data-tour="trip-stops" className="space-y-3">
        {x.stops.map((s) => (
          <StopCard key={s.orderId} s={s} trip={x} onAct={(kind) => setDlg({ kind, stop: s })} onRemove={() => void run('remove', () => api.post(`/trips/${id}/stops/remove`, { orderId: s.orderId, reason: t('Điều phối bỏ khỏi chuyến') }))} />
        ))}
      </div>

      {(x.costs.length > 0 || x.status === 'done') && (
        <Card title={t('Chi phí, giờ công')}>
          {x.status === 'done' && (
            <p className="mb-2 text-sm">
              {t('Giờ chạy {h} giờ, tiền giờ công {money}', { h: Math.round(x.minutes / 6) / 10, money: fmtVnd(x.pay) })}
              {x.km > 0 && ` · ${t('{n} km', { n: x.km })}`}
            </p>
          )}
          <ul className="space-y-1 text-sm">
            {x.costs.map((c) => (
              <li key={c.id} className="flex gap-2">
                <span>{t(TRIP_COST_LABELS[c.kind])}</span>
                {c.liters > 0 && <span className="text-slate-500">{t('{n} lít', { n: c.liters })}</span>}
                <span className="text-slate-500">{c.note}</span>
                <span className="ml-auto">{fmtVnd(c.amount)}</span>
                <Badge color={c.paidBy === 'driver' ? (c.settled ? 'green' : 'amber') : 'slate'}>{c.paidBy === 'driver' ? (c.settled ? t('Đã hoàn') : t('Tài xế ứng')) : t('Cơ sở chi')}</Badge>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <TripDialogs trip={x} dlg={dlg} close={() => setDlg(null)} />
    </div>
  );
}

function Stat({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3">
      <div className="text-xs text-slate-500">{label}</div>
      <div className={cx('text-lg font-semibold', warn && 'text-red-600')}>{value}</div>
    </div>
  );
}

function StopCard({ s, trip, onAct, onRemove }: { s: StopDto; trip: TripDto; onAct: (k: 'deliver' | 'fail') => void; onRemove: () => void }) {
  const can = useApp((st) => st.can);
  const open = s.state === 'pending';
  return (
    <div className={cx('rounded-xl border bg-white p-3', open ? 'border-slate-200' : 'border-slate-100 opacity-75')}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-slate-400">#{s.seq}</span>
        <Link to={`/orders/${s.orderId}`} className="font-semibold text-brand-700 hover:underline">
          {s.orderCode}
        </Link>
        <Badge color={s.state === 'delivered' ? 'green' : s.state === 'failed' ? 'red' : 'slate'}>{t(STOP_STATE_LABELS[s.state])}</Badge>
        {s.attempts > 0 && s.state === 'pending' && <Badge color="amber">{t('Giao lần {n}', { n: s.attempts + 1 })}</Badge>}
        <span className="ml-auto text-sm font-semibold">{s.collect ? t('Thu {money}', { money: fmtVnd(s.collect) }) : t('Không thu tiền')}</span>
      </div>
      <div className="mt-1 text-sm">
        {s.receiverName}{' '}
        <a href={`tel:${s.receiverPhone}`} className="inline-flex items-center gap-1 text-brand-700">
          <Phone size={12} /> {s.receiverPhone}
        </a>
      </div>
      <div className="text-sm text-slate-700">{s.receiverAddress}</div>
      <div className="mt-1 flex flex-wrap gap-x-3 text-xs text-slate-500">
        <span>{t(INSPECT_LABELS[s.inspect])}</span>
        {s.callBefore && <span>{t('Gọi trước')}</span>}
        {s.timeSlot !== 'any' && <span>{t(TIME_SLOT_LABELS[s.timeSlot])}</span>}
        <span>{kg(s.weightG)}</span>
        <span>{t('Gửi: {name}', { name: s.senderName })}</span>
        {s.deliveryNote && <span className="text-amber-700">{s.deliveryNote}</span>}
      </div>
      <div className="mt-2 flex flex-wrap gap-1">
        {s.parcels.map((p) => (
          <Badge key={p.id} color={p.loaded ? 'green' : 'slate'}>
            <span className="font-mono">{p.code}</span>
          </Badge>
        ))}
      </div>
      {open && can('trip.work') && trip.status === 'in_progress' && (
        <div className="mt-3 flex gap-2">
          <Button className="flex-1" onClick={() => onAct('deliver')}>
            <CheckCircle2 size={16} /> {t('Giao thành công')}
          </Button>
          <Button className="flex-1" variant="outline" onClick={() => onAct('fail')}>
            <XCircle size={16} /> {t('Không giao được')}
          </Button>
        </div>
      )}
      {open && can('dispatch.manage') && trip.status === 'planned' && (
        <div className="mt-2 text-right">
          <Button size="xs" variant="ghost" onClick={onRemove}>
            {t('Bỏ khỏi chuyến')}
          </Button>
        </div>
      )}
    </div>
  );
}

function PhotoPick({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="flex items-center gap-3">
      <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold hover:bg-slate-50">
        <Camera size={14} /> {value ? t('Chụp lại') : t('Chụp ảnh')}
        <input type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => e.target.files?.[0] && void shrinkImage(e.target.files[0]).then(onChange)} />
      </label>
      {value && <img src={value} alt="" className="h-14 w-14 rounded border border-slate-200 object-cover" />}
    </div>
  );
}

function TripDialogs({ trip, dlg, close }: { trip: TripDto; dlg: Dlg; close: () => void }) {
  const { busy, run } = useAct([['trip', trip.id], ['trips'], ['orders'], ['order'], ['cod']]);
  const shop = useQuery({ queryKey: ['shop'], queryFn: () => api.get<ShopDto>('/shop') });
  const stop = dlg && 'stop' in dlg ? dlg.stop : null;
  const [key, setKey] = useState(newKey);
  const [deliver, setDeliver] = useState({ receivedBy: '', relation: '', method: 'cash' as PayMethod, photo: '', note: '' });
  const [fail, setFail] = useState({ reason: 'absent' as FailReason, note: '', action: 'retry' as 'retry' | 'return', retryAt: null as number | null, photo: '' });
  const [finish, setFinish] = useState({ km: 0, codes: '', shortageReason: '', note: '' });
  const [cost, setCost] = useState({ kind: 'fuel' as TripCostKind, amount: 0, liters: 0, paidBy: 'driver' as 'driver' | 'company', note: '' });
  const [hand, setHand] = useState({ toTripId: '', orderIds: [] as string[], codes: '', note: '' });
  const [reason, setReason] = useState('');
  const [minutes, setMinutes] = useState(trip.minutes);
  const board = useQuery({ queryKey: ['trips', trip.day], queryFn: () => api.get<TripBoardDto>(`/trips?from=${trip.day}&to=${trip.day}`), enabled: dlg?.kind === 'handover' });
  const done = (r: unknown) => {
    if (r) {
      setKey(newKey());
      setReason('');
      close();
    }
  };
  const codes = (s: string) => s.split(/[\s,;]+/).map((c) => c.trim()).filter(Boolean);
  const footer = (name: string, fn: () => Promise<unknown>, ok: boolean, label = t('Lưu')) => (
    <>
      <Button variant="ghost" onClick={close}>
        {t('Đóng')}
      </Button>
      <Button loading={busy === name} disabled={!ok} onClick={() => void run(name, fn).then(done)}>
        {label}
      </Button>
    </>
  );
  const needPhoto = !!shop.data?.requireProofPhoto;
  const onTrip = trip.stops.filter((s) => s.state === 'failed').flatMap((s) => s.parcels.filter((p) => p.state === 'on_trip').map((p) => p.code));
  return (
    <>
      <Modal
        open={dlg?.kind === 'deliver'}
        onClose={close}
        title={t('Giao thành công {code}', { code: stop?.orderCode ?? '' })}
        footer={
          stop &&
          footer(
            'deliver',
            () => api.post(`/trips/${trip.id}/stops/${stop.orderId}/deliver`, { clientKey: key, from: stop.orderStatus, ...deliver, collected: stop.collect }),
            !!deliver.receivedBy.trim() && (!needPhoto || !!deliver.photo),
            t('Xác nhận đã giao'),
          )
        }
      >
        {stop && (
          <div className="space-y-3">
            <div className="rounded-lg bg-brand-50 p-3 text-center">
              <div className="text-sm text-slate-600">{t('Thu của người nhận')}</div>
              <div className="text-2xl font-bold text-brand-700">{fmtVnd(stop.collect)}</div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t('Người nhận hàng')}>
                <Input value={deliver.receivedBy} onChange={(e) => setDeliver({ ...deliver, receivedBy: e.target.value })} placeholder={stop.receiverName} />
              </Field>
              <Field label={t('Quan hệ với người nhận')}>
                <Input value={deliver.relation} onChange={(e) => setDeliver({ ...deliver, relation: e.target.value })} placeholder={t('Chính chủ, người nhà, bảo vệ…')} />
              </Field>
              {stop.collect > 0 && (
                <Field label={t('Hình thức thu')}>
                  <Select value={deliver.method} onChange={(e) => setDeliver({ ...deliver, method: e.target.value as PayMethod })}>
                    {PAY_METHODS.map((m) => (
                      <option key={m} value={m}>
                        {t(PAY_METHOD_LABELS[m])}
                      </option>
                    ))}
                  </Select>
                </Field>
              )}
            </div>
            <Field label={needPhoto ? t('Ảnh bằng chứng (bắt buộc)') : t('Ảnh bằng chứng')}>
              <PhotoPick value={deliver.photo} onChange={(photo) => setDeliver({ ...deliver, photo })} />
            </Field>
            <Field label={t('Ghi chú')}>
              <Input value={deliver.note} onChange={(e) => setDeliver({ ...deliver, note: e.target.value })} />
            </Field>
          </div>
        )}
      </Modal>

      <Modal
        open={dlg?.kind === 'fail'}
        onClose={close}
        title={t('Không giao được {code}', { code: stop?.orderCode ?? '' })}
        footer={stop && footer('fail', () => api.post(`/trips/${trip.id}/stops/${stop.orderId}/fail`, { clientKey: key, from: stop.orderStatus, ...fail }), fail.reason !== 'other' || !!fail.note.trim())}
      >
        <div className="space-y-3">
          <Field label={t('Lý do')}>
            <Select value={fail.reason} onChange={(e) => setFail({ ...fail, reason: e.target.value as FailReason })}>
              {FAIL_REASONS.map((r) => (
                <option key={r} value={r}>
                  {t(FAIL_REASON_LABELS[r])}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('Ghi chú')}>
            <Input value={fail.note} onChange={(e) => setFail({ ...fail, note: e.target.value })} />
          </Field>
          <div className="flex gap-2">
            <Button variant={fail.action === 'retry' ? 'primary' : 'outline'} onClick={() => setFail({ ...fail, action: 'retry' })}>
              {t('Hẹn giao lại')}
            </Button>
            <Button variant={fail.action === 'return' ? 'primary' : 'outline'} onClick={() => setFail({ ...fail, action: 'return' })}>
              {t('Hoàn người gửi')}
            </Button>
          </div>
          {fail.action === 'retry' && (
            <Field label={t('Người nhận hẹn lúc')}>
              <DateTimeInput value={fail.retryAt} onChange={(v) => setFail({ ...fail, retryAt: v })} defaultTime="09:00" />
            </Field>
          )}
          <Field label={t('Ảnh')}>
            <PhotoPick value={fail.photo} onChange={(photo) => setFail({ ...fail, photo })} />
          </Field>
          <p className="text-xs text-slate-500">{t('Kiện vẫn trên xe, quét trả về kho khi kết thúc chuyến.')}</p>
        </div>
      </Modal>

      <Modal
        open={dlg?.kind === 'finish'}
        onClose={close}
        title={t('Kết thúc chuyến {code}', { code: trip.code })}
        footer={footer('finish', () => api.post(`/trips/${trip.id}/finish`, { km: finish.km, returnedCodes: codes(finish.codes), shortageReason: finish.shortageReason, note: finish.note }), true, t('Kết thúc'))}
      >
        <div className="space-y-3">
          <Field label={t('Số km đã chạy')}>
            <Input type="number" min={0} value={finish.km || ''} onChange={(e) => setFinish({ ...finish, km: Math.max(0, Math.round(Number(e.target.value) || 0)) })} />
          </Field>
          {onTrip.length > 0 && (
            <>
              <Field label={t('Quét kiện mang về kho ({n} kiện)', { n: onTrip.length })} hint={onTrip.join(', ')}>
                <Textarea rows={3} className="font-mono" value={finish.codes} onChange={(e) => setFinish({ ...finish, codes: e.target.value })} placeholder={t('Mỗi mã một dòng')} />
              </Field>
              <Field label={t('Lý do thiếu kiện (nếu có)')}>
                <Input value={finish.shortageReason} onChange={(e) => setFinish({ ...finish, shortageReason: e.target.value })} />
              </Field>
            </>
          )}
          <Field label={t('Ghi chú')}>
            <Input value={finish.note} onChange={(e) => setFinish({ ...finish, note: e.target.value })} />
          </Field>
        </div>
      </Modal>

      <Modal open={dlg?.kind === 'cost'} onClose={close} title={t('Chi phí chuyến')} footer={footer('cost', () => api.post(`/trips/${trip.id}/costs`, { clientKey: key, ...cost }), cost.amount > 0)}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('Loại')}>
            <Select value={cost.kind} onChange={(e) => setCost({ ...cost, kind: e.target.value as TripCostKind, liters: 0 })}>
              {TRIP_COST_KINDS.map((k) => (
                <option key={k} value={k}>
                  {t(TRIP_COST_LABELS[k])}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('Số tiền')}>
            <Input type="number" min={0} step={1000} value={cost.amount || ''} onChange={(e) => setCost({ ...cost, amount: Math.max(0, Number(e.target.value) || 0) })} />
          </Field>
          {cost.kind === 'fuel' && (
            <Field label={t('Số lít')}>
              <Input type="number" min={0} value={cost.liters || ''} onChange={(e) => setCost({ ...cost, liters: Math.max(0, Math.round(Number(e.target.value) || 0)) })} />
            </Field>
          )}
          <Field label={t('Ai trả')}>
            <Select value={cost.paidBy} onChange={(e) => setCost({ ...cost, paidBy: e.target.value as 'driver' | 'company' })}>
              <option value="driver">{t('Tài xế ứng, hoàn khi đối soát')}</option>
              <option value="company">{t('Cơ sở chi')}</option>
            </Select>
          </Field>
          <Field label={t('Ghi chú')} className="sm:col-span-2">
            <Input value={cost.note} onChange={(e) => setCost({ ...cost, note: e.target.value })} />
          </Field>
        </div>
      </Modal>

      <Modal
        open={dlg?.kind === 'handover'}
        onClose={close}
        title={t('Bàn giao đơn sang tài xế khác')}
        footer={footer('handover', () => api.post(`/trips/${trip.id}/handover`, { clientKey: key, toTripId: hand.toTripId, orderIds: hand.orderIds, scannedCodes: codes(hand.codes), note: hand.note }), !!hand.toTripId && hand.orderIds.length > 0 && !!hand.codes.trim(), t('Xác nhận bàn giao'))}
      >
        <div className="space-y-3">
          <Field label={t('Chuyến nhận')}>
            <Select value={hand.toTripId} onChange={(e) => setHand({ ...hand, toTripId: e.target.value })}>
              <option value="">{t('Chọn chuyến')}</option>
              {(board.data?.trips ?? [])
                .filter((b) => b.id !== trip.id && b.driverStaffId !== trip.driverStaffId && (b.status === 'planned' || b.status === 'in_progress'))
                .map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.code} · {b.driverName}
                  </option>
                ))}
            </Select>
          </Field>
          <div className="space-y-1 text-sm">
            {trip.stops
              .filter((s) => s.state === 'pending')
              .map((s) => (
                <label key={s.orderId} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={hand.orderIds.includes(s.orderId)}
                    onChange={(e) => setHand({ ...hand, orderIds: e.target.checked ? [...hand.orderIds, s.orderId] : hand.orderIds.filter((o) => o !== s.orderId) })}
                  />
                  {s.orderCode} · {s.receiverAddress}
                </label>
              ))}
          </div>
          <Field label={t('Tài xế nhận quét mã kiện')}>
            <Textarea rows={3} className="font-mono" value={hand.codes} onChange={(e) => setHand({ ...hand, codes: e.target.value })} placeholder={t('Mỗi mã một dòng')} />
          </Field>
          <Field label={t('Ghi chú')}>
            <Input value={hand.note} onChange={(e) => setHand({ ...hand, note: e.target.value })} />
          </Field>
        </div>
      </Modal>

      <Modal open={dlg?.kind === 'cancel'} onClose={close} title={t('Hủy chuyến {code}', { code: trip.code })} footer={footer('cancel', () => api.post(`/trips/${trip.id}/cancel`, { reason }), !!reason.trim(), t('Hủy chuyến'))}>
        <p className="mb-2 text-sm text-slate-600">{t('Đơn trên chuyến về lại danh sách chờ xếp chuyến, kiện đã quét lên xe được dỡ về kho.')}</p>
        <Field label={t('Lý do')}>
          <Textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
      </Modal>

      <Modal open={dlg?.kind === 'labor'} onClose={close} title={t('Sửa giờ công')} footer={footer('labor', () => api.post(`/trips/${trip.id}/labor`, { minutes, reason }), !!reason.trim())}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('Số phút')}>
            <Input type="number" min={0} max={1440} value={minutes} onChange={(e) => setMinutes(Math.max(0, Math.min(1440, Math.round(Number(e.target.value) || 0))))} />
          </Field>
          <Field label={t('Lý do')}>
            <Input value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
        </div>
      </Modal>
    </>
  );
}
