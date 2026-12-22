// SPDX-License-Identifier: GPL-3.0-or-later
// Chi tiết vận đơn: người gửi, người nhận, kiện và lịch sử quét (theo dõi từng kiện), phí, tiền thu hộ, các lần giao,
// khiếu nại, ảnh, lịch sử. Thao tác: sửa đơn, phụ phí / giảm phí, thu phí, hủy, chuyển hoàn, trả hàng hoàn, khiếu nại, ghi chú, in tem.
import { useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Camera, Printer, Undo2, XCircle } from 'lucide-react';
import {
  CLAIM_KINDS,
  CLAIM_KIND_LABELS,
  CLAIM_STATE_LABELS,
  FAIL_REASON_LABELS,
  FEE_PAYERS,
  FEE_PAYER_LABELS,
  INSPECT_LABELS,
  PARCEL_STATE_LABELS,
  PAY_METHODS,
  PAY_METHOD_LABELS,
  PHOTO_KIND_LABELS,
  SCAN_KIND_LABELS,
  TIME_SLOT_LABELS,
  type ClaimKind,
  type FeePayer,
  type OrderDto,
  type PayMethod,
  type RouteDto,
} from '@delivery/shared';
import { api } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { fmtDateTime, fmtVnd } from '../lib/format.ts';
import { useApp } from '../lib/store.ts';
import { useAct } from '../lib/act.ts';
import { newKey } from '../lib/live.ts';
import { printOrder } from '../lib/print.ts';
import { shrinkImage } from '../lib/image.ts';
import { Badge, Button, Card, Field, Input, Loading, Modal, PageHeader, Select, Textarea } from '../components/ui.tsx';
import { StatusBadge, kg } from '../components/OrderBits.tsx';

type Dialog = 'edit' | 'fee' | 'pay' | 'cancel' | 'toReturn' | 'returnSender' | 'claim' | null;

function Row({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-4 py-0.5">
      <dt className="text-slate-500">{label}</dt>
      <dd className="text-right">{children}</dd>
    </div>
  );
}

export default function OrderDetail() {
  const { id = '' } = useParams();
  const can = useApp((s) => s.can);
  const q = useQuery({ queryKey: ['order', id], queryFn: () => api.get<OrderDto>(`/orders/${id}`) });
  const { busy, run } = useAct([['order', id], ['orders'], ['order-counts'], ['claims']]);
  const [dlg, setDlg] = useState<Dialog>(null);
  const [note, setNote] = useState('');
  if (!q.data) return <Loading />;
  const o = q.data;
  const inHub = o.status === 'in_hub' || o.status === 'sorted';
  const closed = ['delivered', 'returned', 'lost', 'cancelled'].includes(o.status);
  const owed = o.feePayer === 'sender' ? o.feeTotal - o.feePaid : 0;
  const addPhoto = async (files: FileList | null) => {
    for (const file of [...(files ?? [])].slice(0, 4)) {
      const dataUrl = await shrinkImage(file);
      await run('photo', () => api.post(`/orders/${id}/photos`, { kind: closed ? 'damage' : 'intake', dataUrl }));
    }
  };
  const photoUrl = (pid: string) => `/api/v1/orders/${id}/photos/${pid}`;

  return (
    <div className="space-y-4">
      <PageHeader
        back={<Link to="/orders">← {t('Vận đơn')}</Link>}
        title={
          <span className="flex flex-wrap items-center gap-2">
            {o.code} <StatusBadge status={o.status} late={o.late} />
          </span>
        }
        subtitle={`${fmtDateTime(o.createdAt)} · ${o.routeName || t('Chưa phân tuyến')}${o.tripCode ? ` · ${t('Chuyến')} ${o.tripCode}` : ''}`}
        actions={
          <div data-tour="order-actions" className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => void printOrder(id, 'label')}>
              <Printer size={16} /> {t('In tem kiện')}
            </Button>
            <Button variant="secondary" onClick={() => void printOrder(id, 'receipt')}>
              <Printer size={16} /> {t('In phiếu gửi')}
            </Button>
            {can('order.create') && !closed && o.status !== 'out' && <Button variant="outline" onClick={() => setDlg('edit')}>{t('Sửa đơn')}</Button>}
            {can('order.price') && !closed && <Button variant="outline" onClick={() => setDlg('fee')}>{t('Phụ phí, giảm phí')}</Button>}
            {can('order.create') && owed > 0 && o.status !== 'cancelled' && <Button variant="outline" onClick={() => setDlg('pay')}>{t('Thu phí')}</Button>}
            {can('order.create') && inHub && (
              <Button variant="outline" onClick={() => setDlg('toReturn')}>
                <Undo2 size={16} /> {t('Chuyển hoàn')}
              </Button>
            )}
            {can('hub.scan') && o.status === 'returning' && <Button onClick={() => setDlg('returnSender')}>{t('Trả hàng cho người gửi')}</Button>}
            {can('order.create') && o.status !== 'cancelled' && <Button variant="outline" onClick={() => setDlg('claim')}>{t('Khiếu nại')}</Button>}
            {can('order.cancel') && (o.status === 'new' || inHub) && (
              <Button variant="danger" onClick={() => setDlg('cancel')}>
                <XCircle size={16} /> {t('Hủy đơn')}
              </Button>
            )}
          </div>
        }
      />

      <div className="grid items-start gap-4 xl:grid-cols-3">
        <div data-tour="order-people">
          <Card title={t('Người gửi, người nhận')}>
            <dl className="text-sm">
              <Row label={t('Người gửi')}>
                <Link className="text-brand-700 hover:underline" to={`/customers?open=${o.senderId}`}>
                  {o.senderName || '—'}
                </Link>{' '}
                <span className="text-slate-500">{o.senderPhone}</span>
              </Row>
              {o.senderAddress && <Row label={t('Lấy hàng tại')}>{o.senderAddress}</Row>}
              <Row label={t('Người nhận')}>
                {o.receiverName} <span className="text-slate-500">{o.receiverPhone}</span>
              </Row>
              <Row label={t('Địa chỉ giao')}>{o.receiverAddress}</Row>
              <Row label={t('Xem hàng')}>{t(INSPECT_LABELS[o.inspect])}</Row>
              <Row label={t('Khung giờ')}>
                {t(TIME_SLOT_LABELS[o.timeSlot])}
                {o.callBefore ? `, ${t('gọi trước')}` : ''}
              </Row>
              {o.dueAt && <Row label={t('Hạn giao')}>{fmtDateTime(o.dueAt)}</Row>}
              {o.retryAt && <Row label={t('Hẹn giao lại')}>{fmtDateTime(o.retryAt)}</Row>}
              {o.content && <Row label={t('Nội dung hàng')}>{o.content}</Row>}
              {o.declaredValue > 0 && <Row label={t('Giá trị khai')}>{fmtVnd(o.declaredValue)}</Row>}
              {o.deliveryNote && <Row label={t('Ghi chú giao')}>{o.deliveryNote}</Row>}
              {o.receivedBy && <Row label={o.status === 'returned' ? t('Người gửi nhận lại') : t('Người nhận hàng')}>{o.receivedBy}</Row>}
              {o.cancelReason && <Row label={t('Lý do hủy')}>{o.cancelReason}</Row>}
            </dl>
          </Card>
        </div>

        <div data-tour="order-money">
          <Card title={t('Phí, thu hộ')}>
            <dl className="text-sm">
              <Row label={t('Trọng lượng tính cước')}>{kg(o.chargeG)}</Row>
              <Row label={t('Phí vận chuyển')}>{fmtVnd(o.shipping)}</Row>
              {o.codFee > 0 && <Row label={t('Phí thu hộ')}>{fmtVnd(o.codFee)}</Row>}
              {o.expressFee > 0 && <Row label={t('Phụ phí giao nhanh')}>{fmtVnd(o.expressFee)}</Row>}
              {o.surcharge > 0 && <Row label={t('Phụ phí')}>{fmtVnd(o.surcharge)}</Row>}
              {o.discount > 0 && <Row label={t('Giảm phí')}>−{fmtVnd(o.discount)}</Row>}
              {o.feeReason && <Row label={t('Lý do')}>{o.feeReason}</Row>}
              <Row label={<b>{t('Tổng phí')}</b>}>
                <b>{fmtVnd(o.feeTotal)}</b> <span className="text-xs text-slate-500">({t(FEE_PAYER_LABELS[o.feePayer])})</span>
              </Row>
              {o.returnFee > 0 && <Row label={t('Phí hoàn')}>{fmtVnd(o.returnFee)}</Row>}
              {o.feePaid > 0 && <Row label={t('Người gửi đã trả phí')}>{fmtVnd(o.feePaid)}</Row>}
              <Row label={t('Tiền thu hộ (COD)')}>{fmtVnd(o.cod)}</Row>
              <Row label={<b>{t('Tài xế thu của người nhận')}</b>}>
                <b>{fmtVnd(o.collect)}</b>
              </Row>
              {o.codCollected > 0 && <Row label={t('Đã thu')}>{fmtVnd(o.codCollected)}</Row>}
              {['delivered', 'returned', 'lost'].includes(o.status) && (
                <Row label={<b>{t('Tiền đối soát người gửi')}</b>}>
                  <b className={o.settleAmount < 0 ? 'text-red-700' : ''}>{fmtVnd(o.settleAmount)}</b>
                  {o.payoutId ? <div className="text-xs text-emerald-700">{t('Đã đối soát')}</div> : <div className="text-xs text-amber-700">{t('Chờ đối soát')}</div>}
                </Row>
              )}
            </dl>
            {o.payments.length > 0 && (
              <table className="mt-3 w-full text-xs">
                <tbody>
                  {o.payments.map((p) => (
                    <tr key={p.id} className="border-t border-slate-100">
                      <td className="py-1">{fmtDateTime(p.at)}</td>
                      <td className="py-1">{p.kind === 'fee' ? t('Thu phí') : p.kind === 'collect' ? t('Thu khi giao') : t('Hoàn tiền')}</td>
                      <td className="py-1">
                        {t(PAY_METHOD_LABELS[p.method])}
                        {p.collectorName && ` · ${p.collectorName}${p.remitted ? '' : ` (${t('chưa nộp')})`}`}
                      </td>
                      <td className="py-1 text-right">{fmtVnd(p.kind === 'refund' ? -p.amount : p.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
        </div>

        <div data-tour="order-parcels">
          <Card title={t('Kiện hàng ({n})', { n: o.parcelList.length })}>
            <table className="w-full text-sm">
              <tbody>
                {o.parcelList.map((p) => (
                  <tr key={p.id} className="border-t border-slate-100 first:border-0">
                    <td className="py-1.5 font-mono text-xs">{p.code}</td>
                    <td className="py-1.5">
                      {kg(p.weightG)}
                      {p.lengthCm > 0 && <span className="text-xs text-slate-500"> · {`${p.lengthCm}×${p.widthCm}×${p.heightCm}`} cm</span>}
                    </td>
                    <td className="py-1.5 text-right">
                      <Badge color={p.state === 'lost' ? 'red' : p.state === 'delivered' ? 'green' : 'slate'}>{t(PARCEL_STATE_LABELS[p.state])}</Badge>
                      {p.holderName && <div className="text-xs text-slate-500">{p.holderName}</div>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </div>
      </div>

      <div className="grid items-start gap-4 xl:grid-cols-2">
        <div data-tour="order-attempts">
          <Card title={t('Các lần giao')}>
            {o.attemptList.length === 0 ? (
              <p className="text-sm text-slate-500">{t('Chưa giao lần nào.')}</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {o.attemptList.map((a) => (
                  <li key={a.id} className="rounded-lg border border-slate-200 p-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge color={a.result === 'delivered' ? 'green' : 'red'}>
                        {t('Lần {n}', { n: a.n })} · {a.result === 'delivered' ? t('Thành công') : t('Thất bại')}
                      </Badge>
                      <Link to={`/trips/${a.tripId}`} className="text-brand-700 hover:underline">
                        {a.tripCode}
                      </Link>
                      <span className="text-slate-500">{a.driverName}</span>
                      <span className="ml-auto text-xs text-slate-400">{fmtDateTime(a.at)}</span>
                    </div>
                    <div className="mt-1 text-slate-700">
                      {a.result === 'delivered'
                        ? `${t('Giao cho {name}', { name: a.receivedBy })}${a.relation ? ` (${a.relation})` : ''}${a.collected ? ` · ${t('thu')} ${fmtVnd(a.collected)}` : ''}`
                        : `${a.reason ? t(FAIL_REASON_LABELS[a.reason]) : ''}${a.action === 'retry' ? ` · ${t('hẹn giao lại')}${a.retryAt ? ` ${fmtDateTime(a.retryAt)}` : ''}` : a.action === 'return' ? ` · ${t('hoàn người gửi')}` : ''}`}
                      {a.note && <span className="text-slate-500"> · {a.note}</span>}
                    </div>
                    {a.photoId && <img src={photoUrl(a.photoId)} alt="" className="mt-2 h-24 rounded border border-slate-200 object-cover" />}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
        <div data-tour="order-scans">
          <Card title={t('Theo dõi kiện')}>
            {o.scans.length === 0 ? (
              <p className="text-sm text-slate-500">{t('Chưa quét kiện nào.')}</p>
            ) : (
              <table className="w-full text-xs">
                <tbody>
                  {o.scans.map((s) => (
                    <tr key={s.id} className="border-t border-slate-100 first:border-0">
                      <td className="py-1 pr-2 whitespace-nowrap text-slate-500">{fmtDateTime(s.at)}</td>
                      <td className="py-1 pr-2 font-mono">{s.parcelCode}</td>
                      <td className="py-1 pr-2">{t(SCAN_KIND_LABELS[s.kind])}</td>
                      <td className="py-1 text-slate-600">{[s.tripCode, s.staffName, s.note].filter(Boolean).join(' · ')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
        </div>
      </div>

      {o.claims.length > 0 && (
        <Card title={t('Khiếu nại, bồi thường')}>
          <ul className="space-y-1 text-sm">
            {o.claims.map((k) => (
              <li key={k.id} className="flex flex-wrap gap-2">
                <Badge color={k.state === 'open' ? 'amber' : k.state === 'accepted' ? 'green' : 'slate'}>{t(CLAIM_STATE_LABELS[k.state])}</Badge>
                <span>{t(CLAIM_KIND_LABELS[k.kind])}</span>
                <span className="text-slate-600">{k.description}</span>
                {k.state === 'accepted' && <b>{fmtVnd(k.amount)}</b>}
                {k.reason && <span className="text-slate-500">· {k.reason}</span>}
                <Link className="ml-auto text-brand-700 hover:underline" to="/claims">
                  {t('Xử lý')}
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <div className="grid items-start gap-4 xl:grid-cols-2">
        <div data-tour="order-history">
          <Card title={t('Lịch sử')}>
            <div className="mb-3 flex gap-2">
              <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('Thêm ghi chú…')} />
              <Button
                disabled={!note.trim()}
                loading={busy === 'note'}
                onClick={() => void run('note', () => api.post(`/orders/${id}/notes`, { note: note.trim() })).then((r) => r && setNote(''))}
              >
                {t('Ghi')}
              </Button>
            </div>
            <ul className="space-y-1 text-sm">
              {o.events.map((e) => (
                <li key={e.id} className="flex gap-3">
                  <span className="w-32 shrink-0 text-xs text-slate-400">{fmtDateTime(e.at)}</span>
                  <span className="flex-1">
                    {e.note}
                    {e.by && <span className="text-xs text-slate-400"> · {e.by}</span>}
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        </div>
        <Card
          title={t('Ảnh')}
          actions={
            <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold hover:bg-slate-50">
              <Camera size={14} /> {t('Thêm ảnh')}
              <input type="file" accept="image/*" capture="environment" multiple className="hidden" onChange={(e) => void addPhoto(e.target.files)} />
            </label>
          }
        >
          {o.photos.length === 0 ? (
            <p className="text-sm text-slate-500">{t('Chưa có ảnh.')}</p>
          ) : (
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {o.photos.map((p) => (
                <a key={p.id} href={photoUrl(p.id)} target="_blank" rel="noreferrer" className="block">
                  <img src={photoUrl(p.id)} alt={p.caption} className="aspect-square w-full rounded-lg border border-slate-200 object-cover" />
                  <div className="truncate text-xs text-slate-500">{t(PHOTO_KIND_LABELS[p.kind])}</div>
                </a>
              ))}
            </div>
          )}
        </Card>
      </div>

      <OrderDialogs o={o} dlg={dlg} close={() => setDlg(null)} />
    </div>
  );
}

function OrderDialogs({ o, dlg, close }: { o: OrderDto; dlg: Dialog; close: () => void }) {
  const { busy, run } = useAct([['order', o.id], ['orders'], ['order-counts'], ['claims']]);
  const routes = useQuery({ queryKey: ['routes'], queryFn: () => api.get<RouteDto[]>('/routes'), enabled: dlg === 'edit' });
  const [reason, setReason] = useState('');
  const [edit, setEdit] = useState({ receiverName: o.receiverName, receiverPhone: o.receiverPhone, receiverAddress: o.receiverAddress, routeId: o.routeId ?? '', cod: o.cod, feePayer: o.feePayer, express: o.express, deliveryNote: o.deliveryNote });
  const [fee, setFee] = useState({ surcharge: o.surcharge, discount: o.discount });
  const [pay, setPay] = useState<{ method: PayMethod; amount: number }>({ method: 'cash', amount: Math.max(0, o.feeTotal - o.feePaid) });
  const [receivedBy, setReceivedBy] = useState(o.senderName);
  const [claim, setClaim] = useState<{ kind: ClaimKind; description: string; requested: number; parcelId: string }>({ kind: 'damage', description: '', requested: 0, parcelId: '' });
  const [key] = useState(newKey);
  const done = (r: unknown) => {
    if (r) {
      setReason('');
      close();
    }
  };
  const reasonField = (label = t('Lý do')) => (
    <Field label={label}>
      <Textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
    </Field>
  );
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
  return (
    <>
      <Modal open={dlg === 'edit'} onClose={close} title={t('Sửa đơn {code}', { code: o.code })} footer={footer('edit', () => api.put(`/orders/${o.id}`, { from: o.status, ...edit, routeId: edit.routeId || null, reason }), !!reason.trim())}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('Tên người nhận')}>
            <Input value={edit.receiverName} onChange={(e) => setEdit({ ...edit, receiverName: e.target.value })} />
          </Field>
          <Field label={t('Số điện thoại người nhận')}>
            <Input value={edit.receiverPhone} onChange={(e) => setEdit({ ...edit, receiverPhone: e.target.value })} />
          </Field>
          <Field label={t('Địa chỉ giao')} className="sm:col-span-2">
            <Input value={edit.receiverAddress} onChange={(e) => setEdit({ ...edit, receiverAddress: e.target.value })} />
          </Field>
          <Field label={t('Tuyến')}>
            <Select value={edit.routeId} onChange={(e) => setEdit({ ...edit, routeId: e.target.value })}>
              {(routes.data ?? []).map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('Tiền thu hộ (COD)')}>
            <Input type="number" min={0} value={edit.cod} onChange={(e) => setEdit({ ...edit, cod: Math.max(0, Number(e.target.value) || 0) })} />
          </Field>
          <Field label={t('Ai trả phí giao')}>
            <Select value={edit.feePayer} onChange={(e) => setEdit({ ...edit, feePayer: e.target.value as FeePayer })}>
              {FEE_PAYERS.map((p) => (
                <option key={p} value={p}>
                  {t(FEE_PAYER_LABELS[p])}
                </option>
              ))}
            </Select>
          </Field>
          <label className="flex items-center gap-2 pt-6 text-sm">
            <input type="checkbox" checked={edit.express} onChange={(e) => setEdit({ ...edit, express: e.target.checked })} /> {t('Giao nhanh')}
          </label>
          <Field label={t('Ghi chú cho tài xế')} className="sm:col-span-2">
            <Input value={edit.deliveryNote} onChange={(e) => setEdit({ ...edit, deliveryNote: e.target.value })} />
          </Field>
          <div className="sm:col-span-2">{reasonField(t('Lý do sửa (bắt buộc)'))}</div>
        </div>
      </Modal>

      <Modal open={dlg === 'fee'} onClose={close} title={t('Phụ phí, giảm phí')} footer={footer('fee', () => api.post(`/orders/${o.id}/fee`, { ...fee, reason }), !!reason.trim())}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('Phụ phí (đồng)')}>
            <Input type="number" min={0} step={1000} value={fee.surcharge} onChange={(e) => setFee({ ...fee, surcharge: Math.max(0, Number(e.target.value) || 0) })} />
          </Field>
          <Field label={t('Giảm phí (đồng)')}>
            <Input type="number" min={0} step={1000} value={fee.discount} onChange={(e) => setFee({ ...fee, discount: Math.max(0, Number(e.target.value) || 0) })} />
          </Field>
        </div>
        {reasonField()}
      </Modal>

      <Modal open={dlg === 'pay'} onClose={close} title={t('Thu phí của người gửi')} footer={footer('pay', () => api.post(`/orders/${o.id}/payments`, { clientKey: key, ...pay }), pay.amount > 0)}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('Hình thức')}>
            <Select value={pay.method} onChange={(e) => setPay({ ...pay, method: e.target.value as PayMethod })}>
              {PAY_METHODS.map((m) => (
                <option key={m} value={m}>
                  {t(PAY_METHOD_LABELS[m])}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('Số tiền')}>
            <Input type="number" min={0} value={pay.amount} onChange={(e) => setPay({ ...pay, amount: Math.max(0, Number(e.target.value) || 0) })} />
          </Field>
        </div>
      </Modal>

      <Modal open={dlg === 'cancel'} onClose={close} title={t('Hủy đơn {code}', { code: o.code })} footer={footer('cancel', () => api.post(`/orders/${o.id}/cancel`, { from: o.status, reason }), !!reason.trim(), t('Hủy đơn'))}>
        <p className="mb-2 text-sm text-slate-600">{t('Phí người gửi đã trả sẽ được ghi hoàn lại.')}</p>
        {reasonField()}
      </Modal>

      <Modal open={dlg === 'toReturn'} onClose={close} title={t('Chuyển sang hoàn hàng')} footer={footer('toReturn', () => api.post(`/orders/${o.id}/to-return`, { from: o.status, reason }), !!reason.trim())}>
        <p className="mb-2 text-sm text-slate-600">{t('Đơn thôi giao, sẽ hoàn lại người gửi. Phí hoàn tính theo Cài đặt.')}</p>
        {reasonField()}
      </Modal>

      <Modal
        open={dlg === 'returnSender'}
        onClose={close}
        title={t('Trả hàng hoàn cho người gửi')}
        footer={footer('returnSender', () => api.post(`/orders/${o.id}/return-sender`, { clientKey: key, from: o.status, receivedBy, note: reason }), !!receivedBy.trim())}
      >
        <Field label={t('Người nhận lại hàng')}>
          <Input value={receivedBy} onChange={(e) => setReceivedBy(e.target.value)} />
        </Field>
        {reasonField(t('Ghi chú'))}
      </Modal>

      <Modal
        open={dlg === 'claim'}
        onClose={close}
        title={t('Ghi khiếu nại')}
        footer={footer('claim', () => api.post(`/orders/${o.id}/claims`, { clientKey: key, ...claim, parcelId: claim.parcelId || null }), !!claim.description.trim())}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('Loại')}>
            <Select value={claim.kind} onChange={(e) => setClaim({ ...claim, kind: e.target.value as ClaimKind })}>
              {CLAIM_KINDS.map((k) => (
                <option key={k} value={k}>
                  {t(CLAIM_KIND_LABELS[k])}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('Kiện')}>
            <Select value={claim.parcelId} onChange={(e) => setClaim({ ...claim, parcelId: e.target.value })}>
              <option value="">{t('Cả đơn')}</option>
              {o.parcelList.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('Mô tả')} className="sm:col-span-2">
            <Textarea rows={2} value={claim.description} onChange={(e) => setClaim({ ...claim, description: e.target.value })} />
          </Field>
          <Field label={t('Người gửi đề nghị bồi thường (đồng)')}>
            <Input type="number" min={0} value={claim.requested} onChange={(e) => setClaim({ ...claim, requested: Math.max(0, Number(e.target.value) || 0) })} />
          </Field>
        </div>
      </Modal>
    </>
  );
}
