// SPDX-License-Identifier: GPL-3.0-or-later
// Nhận đơn (BR-01 → BR-05, BR-08): người gửi, người nhận, địa chỉ giao, tuyến, các kiện (cân, đo), tiền thu hộ, người trả phí,
// yêu cầu giao (cho xem hàng, gọi trước, khung giờ, hạn giao). Phí tính thử ngay trên màn hình; máy chủ tính lại khi lưu.
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Camera, Plus, Trash2 } from 'lucide-react';
import {
  FEE_PAYERS,
  FEE_PAYER_LABELS,
  INSPECT_LABELS,
  INSPECT_OPTIONS,
  PAY_METHODS,
  PAY_METHOD_LABELS,
  TIME_SLOTS,
  TIME_SLOT_LABELS,
  type CustomerDto,
  type FeePayer,
  type FeeQuote,
  type InspectOption,
  type OrderCreateResultDto,
  type PayMethod,
  type RouteDto,
  type ShopDto,
  type TimeSlot,
} from '@delivery/shared';
import { api } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { fmtVnd } from '../lib/format.ts';
import { toast, useApp } from '../lib/store.ts';
import { useAct } from '../lib/act.ts';
import { newKey } from '../lib/live.ts';
import { printOrder } from '../lib/print.ts';
import { shrinkImage } from '../lib/image.ts';
import { Button, Card, DateTimeInput, Field, Input, PageHeader, Select, Switch, Textarea } from '../components/ui.tsx';
import { kg } from '../components/OrderBits.tsx';
import { useDebounced } from './Orders.tsx';

interface ParcelDraft {
  kg: string;
  l: string;
  w: string;
  h: string;
}
const blankParcel: ParcelDraft = { kg: '', l: '', w: '', h: '' };
const toInt = (v: string, max: number) => Math.max(0, Math.min(max, Math.round(Number(v.replace(',', '.')) || 0)));
const toGram = (v: string) => Math.max(0, Math.min(100_000, Math.round((Number(v.replace(',', '.')) || 0) * 1000)));

export default function OrderNew() {
  const nav = useNavigate();
  const can = useApp((s) => s.can);
  const shop = useQuery({ queryKey: ['shop'], queryFn: () => api.get<ShopDto>('/shop') });
  const routes = useQuery({ queryKey: ['routes'], queryFn: () => api.get<RouteDto[]>('/routes') });
  const [key] = useState(newKey);
  const [f, setF] = useState({
    senderId: null as string | null,
    senderName: '',
    senderPhone: '',
    senderAddress: '',
    receiverName: '',
    receiverPhone: '',
    receiverAddress: '',
    routeId: '',
    content: '',
    declaredValue: 0,
    cod: 0,
    feePayer: 'sender' as FeePayer,
    express: false,
    inspect: 'view' as InspectOption,
    callBefore: true,
    timeSlot: 'any' as TimeSlot,
    dueAt: null as number | null,
    deliveryNote: '',
    receivedNow: true,
  });
  const [parcels, setParcels] = useState<ParcelDraft[]>([{ ...blankParcel }]);
  const [payNow, setPayNow] = useState<PayMethod | ''>('');
  const [photos, setPhotos] = useState<string[]>([]);
  const [print, setPrint] = useState<boolean | null>(null);
  const [quote, setQuote] = useState<(FeeQuote & { chargeG: number }) | null>(null);
  const { busy, run } = useAct([['orders'], ['order-counts'], ['customers']]);
  const phoneDigits = f.senderPhone.replace(/\D/g, '');
  const found = useQuery({
    queryKey: ['customers', f.senderPhone],
    queryFn: () => api.get<CustomerDto[]>(`/customers?q=${encodeURIComponent(f.senderPhone)}`),
    enabled: phoneDigits.length >= 4 && !f.senderId,
  });
  const parcelIn = parcels.map((p) => ({ weightG: toGram(p.kg), lengthCm: toInt(p.l, 300), widthCm: toInt(p.w, 300), heightCm: toInt(p.h, 300) }));
  const quoteBody = useDebounced(JSON.stringify({ routeId: f.routeId, parcels: parcelIn, cod: f.cod, express: f.express }), 250);
  useEffect(() => {
    const b = JSON.parse(quoteBody) as { routeId: string };
    if (!b.routeId) return setQuote(null);
    api.post<FeeQuote & { chargeG: number }>('/orders/quote', b).then(setQuote, () => setQuote(null));
  }, [quoteBody]);
  const autoPrint = print ?? shop.data?.autoPrint ?? false;
  const feeTotal = quote?.total ?? 0;
  const collect = f.cod + (f.feePayer === 'receiver' ? feeTotal : 0);

  const save = async () => {
    const r = await run('save', () =>
      api.post<OrderCreateResultDto>('/orders', {
        clientKey: key,
        ...f,
        routeId: f.routeId || null,
        parcels: parcelIn.map((p) => ({ ...p, note: '' })),
        feePaidMethod: f.feePayer === 'sender' && payNow ? payNow : null,
      }),
    );
    if (!r) return;
    for (const p of photos) await api.post(`/orders/${r.order.id}/photos`, { kind: 'intake', dataUrl: p }).catch(() => toast(t('Một ảnh chưa lưu được, thêm lại ở chi tiết đơn'), 'error'));
    for (const w of r.warnings) toast(w, 'info');
    toast(t('Đã nhận đơn {code}', { code: r.order.code }));
    if (autoPrint) void printOrder(r.order.id, 'label');
    nav(`/orders/${r.order.id}`);
  };
  const addPhotos = async (files: FileList | null) => {
    const out: string[] = [];
    for (const file of [...(files ?? [])].slice(0, 8 - photos.length)) out.push(await shrinkImage(file));
    setPhotos([...photos, ...out]);
  };
  const S = (k: 'senderName' | 'senderPhone' | 'senderAddress' | 'receiverName' | 'receiverPhone' | 'receiverAddress' | 'content' | 'deliveryNote') => ({
    value: f[k],
    onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value, ...(k === 'senderPhone' || k === 'senderName' ? { senderId: null } : {}) }),
  });
  const ready = f.receiverName.trim() && f.receiverPhone.replace(/\D/g, '').length >= 8 && f.receiverAddress.trim() && f.routeId && (f.senderName.trim() || phoneDigits) && parcelIn.every((p) => p.weightG > 0);
  const setParcel = (k: number, p: Partial<ParcelDraft>) => setParcels(parcels.map((x, i) => (i === k ? { ...x, ...p } : x)));

  return (
    <div className="space-y-4">
      <PageHeader
        title={t('Nhận đơn')}
        subtitle={t('Ghi đủ người nhận, địa chỉ, cân từng kiện và tiền thu hộ để tính phí, phân tuyến, giao đúng.')}
        actions={
          <>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={autoPrint} onChange={(e) => setPrint(e.target.checked)} /> {t('In tem kiện')}
            </label>
            <Button data-tour="intake-save" onClick={() => void save()} loading={busy === 'save'} disabled={!ready}>
              {t('Lưu đơn')}
            </Button>
          </>
        }
      />
      <div className="grid items-start gap-4 xl:grid-cols-2">
        <div data-tour="intake-sender">
          <Card title={t('Người gửi')}>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t('Số điện thoại')}>
                <Input {...S('senderPhone')} inputMode="tel" autoFocus />
              </Field>
              <Field label={t('Tên người gửi, cửa hàng')}>
                <Input {...S('senderName')} />
              </Field>
            </div>
            {found.data && found.data.length > 0 && (
              <ul className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200 text-sm">
                {found.data.slice(0, 4).map((c) => (
                  <li key={c.id}>
                    <button
                      className="flex w-full gap-2 px-3 py-1.5 text-left hover:bg-slate-50"
                      onClick={() => setF({ ...f, senderId: c.id, senderName: c.name, senderPhone: c.phone, senderAddress: f.senderAddress || c.address })}
                    >
                      <span className="flex-1 font-medium">{c.name || t('(chưa có tên)')}</span>
                      <span className="truncate text-slate-500">{[c.phone, c.address].filter(Boolean).join(' · ')}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {f.senderId && <p className="mt-2 text-xs text-emerald-700">{t('Người gửi cũ: đơn gắn vào hồ sơ có sẵn.')}</p>}
            <Field className="mt-3" label={t('Địa chỉ lấy hàng')}>
              <Input {...S('senderAddress')} placeholder={t('Bỏ trống nếu người gửi mang hàng tới quầy')} />
            </Field>
            <div className="mt-3 flex flex-wrap items-center gap-4">
              <label className="flex items-center gap-2 text-sm"><Switch checked={f.receivedNow} onChange={(v) => setF({ ...f, receivedNow: v })} label={t('Hàng đã ở quầy, nhận luôn vào kho')} /><span>{t('Hàng đã ở quầy, nhận luôn vào kho')}</span></label>
            </div>
          </Card>
        </div>

        <div data-tour="intake-receiver">
          <Card title={t('Người nhận, địa chỉ giao')}>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t('Tên người nhận')}>
                <Input {...S('receiverName')} />
              </Field>
              <Field label={t('Số điện thoại người nhận')}>
                <Input {...S('receiverPhone')} inputMode="tel" />
              </Field>
              <Field label={t('Địa chỉ giao')} className="sm:col-span-2">
                <Input {...S('receiverAddress')} placeholder={t('Số nhà, ngõ, đường, phường')} />
              </Field>
              <Field label={t('Tuyến')} hint={t('Kho phân lại tuyến được khi quét')}>
                <Select value={f.routeId} onChange={(e) => setF({ ...f, routeId: e.target.value })}>
                  <option value="">{t('Chọn tuyến')}</option>
                  {(routes.data ?? [])
                    .filter((r) => r.active)
                    .map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                        {r.code ? ` (${r.code})` : ''}
                      </option>
                    ))}
                </Select>
              </Field>
              <Field label={t('Hạn giao')} hint={t('Bỏ trống: theo cam kết của tuyến')}>
                <DateTimeInput value={f.dueAt} onChange={(v) => setF({ ...f, dueAt: v })} defaultTime="17:00" />
              </Field>
            </div>
          </Card>
        </div>

        <div data-tour="intake-parcels">
          <Card title={t('Kiện hàng')}>
            <p className="mb-2 text-xs text-slate-500">{t('Cân từng kiện. Hàng nhẹ mà cồng kềnh thì đo dài, rộng, cao để tính trọng lượng quy đổi.')}</p>
            <div className="space-y-2">
              {parcels.map((p, k) => (
                <div key={k} className="flex flex-wrap items-end gap-2">
                  <span className="w-8 pb-2 text-sm text-slate-500">#{k + 1}</span>
                  <Field label={t('Nặng (kg)')} className="w-24">
                    <Input inputMode="decimal" value={p.kg} onChange={(e) => setParcel(k, { kg: e.target.value })} />
                  </Field>
                  <Field label={t('Dài (cm)')} className="w-20">
                    <Input inputMode="numeric" value={p.l} onChange={(e) => setParcel(k, { l: e.target.value })} />
                  </Field>
                  <Field label={t('Rộng (cm)')} className="w-20">
                    <Input inputMode="numeric" value={p.w} onChange={(e) => setParcel(k, { w: e.target.value })} />
                  </Field>
                  <Field label={t('Cao (cm)')} className="w-20">
                    <Input inputMode="numeric" value={p.h} onChange={(e) => setParcel(k, { h: e.target.value })} />
                  </Field>
                  {parcels.length > 1 && (
                    <Button variant="ghost" size="sm" onClick={() => setParcels(parcels.filter((_, i) => i !== k))} title={t('Bỏ kiện')}>
                      <Trash2 size={14} />
                    </Button>
                  )}
                </div>
              ))}
            </div>
            {parcels.length < 50 && (
              <Button className="mt-2" variant="outline" size="sm" onClick={() => setParcels([...parcels, { ...blankParcel }])}>
                <Plus size={14} /> {t('Thêm kiện')}
              </Button>
            )}
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <Field label={t('Nội dung hàng')}>
                <Input {...S('content')} placeholder={t('Quần áo, mỹ phẩm, đồ gia dụng…')} />
              </Field>
              <Field label={t('Giá trị hàng khai (đồng)')} hint={t('Để tính mức bồi thường khi hỏng, mất')}>
                <Input type="number" min={0} step={10000} value={f.declaredValue || ''} onChange={(e) => setF({ ...f, declaredValue: Math.max(0, Number(e.target.value) || 0) })} />
              </Field>
            </div>
            <div className="mt-4">
              <div className="mb-1 flex items-center justify-between">
                <span className="text-sm font-medium text-slate-700">{t('Ảnh hàng lúc nhận')}</span>
                {photos.length < 8 && (
                  <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold hover:bg-slate-50">
                    <Camera size={14} /> {t('Chụp, chọn ảnh')}
                    <input type="file" accept="image/*" capture="environment" multiple className="hidden" onChange={(e) => void addPhotos(e.target.files)} />
                  </label>
                )}
              </div>
              {photos.length > 0 && (
                <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">
                  {photos.map((p, k) => (
                    <button key={k} className="aspect-square overflow-hidden rounded-lg border border-slate-200" onClick={() => setPhotos(photos.filter((_, i) => i !== k))} title={t('Bấm để bỏ ảnh')}>
                      <img src={p} alt="" className="h-full w-full object-cover" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </Card>
        </div>

        <div data-tour="intake-money">
          <Card title={t('Thu hộ, phí, yêu cầu giao')}>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t('Tiền thu hộ (COD)')}>
                <Input type="number" min={0} step={1000} value={f.cod || ''} onChange={(e) => setF({ ...f, cod: Math.max(0, Math.round(Number(e.target.value) || 0)) })} />
              </Field>
              <Field label={t('Ai trả phí giao')}>
                <Select value={f.feePayer} onChange={(e) => setF({ ...f, feePayer: e.target.value as FeePayer })}>
                  {FEE_PAYERS.map((p) => (
                    <option key={p} value={p}>
                      {t(FEE_PAYER_LABELS[p])}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label={t('Cho người nhận xem hàng')}>
                <Select value={f.inspect} onChange={(e) => setF({ ...f, inspect: e.target.value as InspectOption })}>
                  {INSPECT_OPTIONS.map((p) => (
                    <option key={p} value={p}>
                      {t(INSPECT_LABELS[p])}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label={t('Khung giờ giao')}>
                <Select value={f.timeSlot} onChange={(e) => setF({ ...f, timeSlot: e.target.value as TimeSlot })}>
                  {TIME_SLOTS.map((p) => (
                    <option key={p} value={p}>
                      {t(TIME_SLOT_LABELS[p])}
                    </option>
                  ))}
                </Select>
              </Field>
              <div className="flex flex-col gap-2 sm:col-span-2">
                <label className="flex items-center gap-2 text-sm"><Switch checked={f.callBefore} onChange={(v) => setF({ ...f, callBefore: v })} label={t('Gọi trước khi giao')} /><span>{t('Gọi trước khi giao')}</span></label>
                <label className="flex items-center gap-2 text-sm"><Switch checked={f.express} onChange={(v) => setF({ ...f, express: v })} label={t('Giao nhanh (có phụ phí)')} /><span>{t('Giao nhanh (có phụ phí)')}</span></label>
              </div>
              <Field label={t('Ghi chú cho tài xế')} className="sm:col-span-2">
                <Textarea rows={2} {...S('deliveryNote')} placeholder={t('Hàng dễ vỡ, giao giờ hành chính, gửi bảo vệ tòa nhà…')} />
              </Field>
            </div>
            <div data-tour="intake-fee" className="mt-4 rounded-lg bg-slate-50 p-3 text-sm">
              {!quote ? (
                <p className="text-slate-500">{t('Chọn tuyến và cân kiện để xem phí.')}</p>
              ) : (
                <dl className="grid grid-cols-2 gap-x-4 gap-y-1">
                  <dt className="text-slate-500">{t('Trọng lượng tính cước')}</dt>
                  <dd className="text-right">{kg(quote.chargeG)}</dd>
                  <dt className="text-slate-500">{t('Phí vận chuyển')}</dt>
                  <dd className="text-right">{fmtVnd(quote.shipping)}</dd>
                  {quote.codFee > 0 && (
                    <>
                      <dt className="text-slate-500">{t('Phí thu hộ')}</dt>
                      <dd className="text-right">{fmtVnd(quote.codFee)}</dd>
                    </>
                  )}
                  {quote.express > 0 && (
                    <>
                      <dt className="text-slate-500">{t('Phụ phí giao nhanh')}</dt>
                      <dd className="text-right">{fmtVnd(quote.express)}</dd>
                    </>
                  )}
                  <dt className="font-semibold">{t('Tổng phí')}</dt>
                  <dd className="text-right font-semibold">{fmtVnd(feeTotal)}</dd>
                  <dt className="font-semibold text-brand-700">{t('Tài xế thu của người nhận')}</dt>
                  <dd className="text-right font-semibold text-brand-700">{fmtVnd(collect)}</dd>
                </dl>
              )}
              {f.feePayer === 'sender' && can('order.create') && (
                <Field className="mt-3" label={t('Người gửi trả phí ngay')}>
                  <Select value={payNow} onChange={(e) => setPayNow(e.target.value as PayMethod | '')}>
                    <option value="">{t('Chưa trả, trừ khi đối soát')}</option>
                    {PAY_METHODS.map((m) => (
                      <option key={m} value={m}>
                        {t(PAY_METHOD_LABELS[m])}
                      </option>
                    ))}
                  </Select>
                </Field>
              )}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
