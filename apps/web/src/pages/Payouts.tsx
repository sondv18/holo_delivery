// SPDX-License-Identifier: GPL-3.0-or-later
// ĐỐI SOÁT NGƯỜI GỬI (BR-35): đơn đã khép (giao thành công, hoàn, thất lạc) và bồi thường đã chấp nhận gom theo người gửi.
// Chuyển trả = tiền thu hộ − phí người gửi chịu − phí hoàn + bồi thường (âm: người gửi còn nợ phí).
// Đơn còn tiền ở tài xế hoặc còn khiếu nại chờ xử lý thì phải chờ. Số trên màn lệch với máy chủ thì báo tải lại (STALE).
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import { Banknote, Printer, Wallet } from 'lucide-react';
import {
  CLAIM_KIND_LABELS,
  ORDER_STATUS_COLORS,
  ORDER_STATUS_LABELS,
  PAY_METHOD_LABELS,
  PAY_METHODS,
  payoutVietQr,
  type PayMethod,
  type PayoutDetailDto,
  type PayoutsDto,
  type PayoutSenderDto,
} from '@delivery/shared';
import { ApiError, api, errMsg } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { fmtDate, fmtDateTime, fmtVnd } from '../lib/format.ts';
import { newKey } from '../lib/live.ts';
import { printPayout } from '../lib/print.ts';
import { QrImage } from '../components/QrImage.tsx';
import { toast, useApp } from '../lib/store.ts';
import { Badge, Button, Card, Empty, Field, Input, Loading, Modal, PageHeader, Select, cx } from '../components/ui.tsx';

const WHY_LABELS = { cod_held: 'Tài xế chưa nộp tiền thu hộ', claim_open: 'Khiếu nại chưa xử lý' } as const;

export default function Payouts() {
  const can = useApp((s) => s.can)('payout.manage');
  const q = useQuery({ queryKey: ['payouts'], queryFn: () => api.get<PayoutsDto>('/payouts'), enabled: can });
  const [pick, setPick] = useState<string | null>(null);
  const [view, setView] = useState<string | null>(null);
  if (!can)
    return (
      <div>
        <PageHeader title={t('Đối soát người gửi')} />
        <Empty title={t('Bạn không có quyền đối soát người gửi')} />
      </div>
    );
  const d = q.data;
  const sender = d?.senders.find((s) => s.customerId === pick) ?? null;
  return (
    <div className="space-y-4">
      <PageHeader title={t('Đối soát người gửi')} subtitle={t('Chuyển trả tiền thu hộ cho người gửi sau khi trừ phí người gửi chịu và phí hoàn, cộng bồi thường đã chấp nhận.')} />
      {!d ? (
        <Loading />
      ) : (
        <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <div data-tour="payouts-senders">
            <Card title={t('Người gửi chờ đối soát')}>
              {!d.senders.length ? (
                <Empty icon={<Wallet size={28} />} title={t('Không có người gửi nào chờ đối soát')} />
              ) : (
                <ul className="divide-y divide-slate-100 text-sm">
                  {d.senders.map((s) => (
                    <li key={s.customerId}>
                      <button
                        className={cx('flex w-full flex-wrap items-center gap-2 rounded px-2 py-2 text-left hover:bg-slate-50', pick === s.customerId && 'bg-brand-50 hover:bg-brand-50')}
                        onClick={() => setPick(s.customerId)}
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-semibold">{s.name || s.phone}</span>
                          <span className="block text-xs text-slate-500">
                            {t('{n} đơn', { n: s.lines.length })}
                            {s.claims.length > 0 && ` · ${t('{n} bồi thường', { n: s.claims.length })}`}
                            {s.waiting.length > 0 && ` · ${t('{n} đơn chờ', { n: s.waiting.length })}`}
                          </span>
                        </span>
                        <span className={cx('font-bold tabular', s.total < 0 && 'text-red-600')}>{fmtVnd(s.total)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-3 text-xs text-slate-500">{t('Số dương: trả người gửi. Số âm: người gửi còn nợ phí.')}</p>
            </Card>
          </div>
          {sender ? (
            <SenderPanel key={sender.customerId} s={sender} />
          ) : (
            <Card>
              <Empty icon={<Banknote size={28} />} title={t('Chọn một người gửi để đối soát')}>
                {t('Danh sách đơn đã khép của người gửi hiện ở đây; bỏ chọn đơn nào chưa muốn đối soát.')}
              </Empty>
            </Card>
          )}
        </div>
      )}
      {d && (
        <div data-tour="payouts-history">
          <Card title={t('Lịch sử đối soát')}>
            {!d.history.length ? (
              <p className="text-sm text-slate-500">{t('Chưa có lần đối soát nào.')}</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm tabular">
                  <thead className="text-left text-xs text-slate-500">
                    <tr>
                      <th className="py-1 pr-3">{t('Mã')}</th>
                      <th className="pr-3">{t('Ngày')}</th>
                      <th className="pr-3">{t('Người gửi')}</th>
                      <th className="pr-3 text-right">{t('Số đơn')}</th>
                      <th className="pr-3 text-right">{t('Thu hộ')}</th>
                      <th className="pr-3 text-right">{t('Phí')}</th>
                      <th className="pr-3 text-right">{t('Bồi thường')}</th>
                      <th className="pr-3 text-right">{t('Số tiền')}</th>
                      <th className="pr-3">{t('Cách trả')}</th>
                      <th>{t('Người làm')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {d.history.map((h) => (
                      <tr key={h.id} className="cursor-pointer hover:bg-slate-50" onClick={() => setView(h.id)}>
                        <td className="py-1.5 pr-3 font-semibold text-brand-700">{h.code}</td>
                        <td className="pr-3 text-slate-500">{fmtDate(h.day)}</td>
                        <td className="pr-3">{h.name}</td>
                        <td className="pr-3 text-right">{h.orders}</td>
                        <td className="pr-3 text-right">{fmtVnd(h.cod)}</td>
                        <td className="pr-3 text-right">{h.fees ? `−${fmtVnd(h.fees)}` : '—'}</td>
                        <td className="pr-3 text-right">{h.compensation ? `+${fmtVnd(h.compensation)}` : '—'}</td>
                        <td className={cx('pr-3 text-right font-semibold', h.amount < 0 && 'text-red-600')}>{fmtVnd(h.amount)}</td>
                        <td className="pr-3 text-xs text-slate-500">{t(PAY_METHOD_LABELS[h.method])}</td>
                        <td className="text-xs text-slate-400">{h.by}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}
      {view && <PayoutDialog id={view} onClose={() => setView(null)} />}
    </div>
  );
}

/** Đơn và bồi thường của một người gửi: mặc định chọn hết, bỏ chọn dòng nào thì tổng tính lại. */
function SenderPanel({ s }: { s: PayoutSenderDto }) {
  const qc = useQueryClient();
  // Lưu các dòng bị bỏ chọn, để dòng mới về (tải lại) mặc định được chọn
  const [offOrders, setOffOrders] = useState<Set<string>>(new Set());
  const [offClaims, setOffClaims] = useState<Set<string>>(new Set());
  const [method, setMethod] = useState<PayMethod>('transfer');
  const [note, setNote] = useState('');
  const [key, setKey] = useState(newKey);
  const [busy, setBusy] = useState(false);
  const lines = s.lines.filter((l) => !offOrders.has(l.orderId));
  const claims = s.claims.filter((k) => !offClaims.has(k.claimId));
  const amount = lines.reduce((a, l) => a + l.amount, 0) + claims.reduce((a, k) => a + k.amount, 0);
  const flip = (set: Set<string>, id: string, upd: (x: Set<string>) => void) => {
    const n = new Set(set);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    upd(n);
  };
  const allOn = offOrders.size === 0 && offClaims.size === 0;
  const submit = async () => {
    setBusy(true);
    try {
      const r = await api.post<PayoutDetailDto>('/payouts', { clientKey: key, customerId: s.customerId, orderIds: lines.map((l) => l.orderId), claimIds: claims.map((k) => k.claimId), amount, method, note });
      toast(t('Đã đối soát {code}', { code: r.code }));
      setKey(newKey());
      for (const k of [['payouts'], ['cash'], ['customers'], ['customer'], ['orders'], ['order'], ['report']]) void qc.invalidateQueries({ queryKey: k });
    } catch (e) {
      toast(errMsg(e), 'error');
      if (e instanceof ApiError && e.code === 'STALE') void qc.invalidateQueries({ queryKey: ['payouts'] });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card
      title={s.name || s.phone}
      actions={
        <span className="text-sm text-slate-500">
          {s.phone}
        </span>
      }
    >
      <div className={cx('mb-3 rounded-lg px-3 py-2 text-sm', s.bank ? 'bg-slate-50 text-slate-700' : 'bg-amber-50 text-amber-900')}>
        <span className="font-medium">{t('Tài khoản nhận tiền')}: </span>
        {s.bank || t('Chưa khai tài khoản ngân hàng, cập nhật ở màn Người gửi.')}
      </div>
      <PayoutQr bank={s.bankInfo} amount={amount} note={`Doi soat ${s.phone || s.name}`} show={method === 'transfer'} />

      <div data-tour="payouts-lines">
        {s.lines.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm tabular">
              <thead className="text-left text-xs text-slate-500">
                <tr>
                  <th className="w-8 py-1">
                    <input
                      type="checkbox"
                      aria-label={t('Chọn tất cả')}
                      checked={allOn}
                      onChange={() => {
                        setOffOrders(allOn ? new Set(s.lines.map((l) => l.orderId)) : new Set());
                        setOffClaims(allOn ? new Set(s.claims.map((k) => k.claimId)) : new Set());
                      }}
                    />
                  </th>
                  <th className="pr-3">{t('Đơn')}</th>
                  <th className="pr-3">{t('Trạng thái')}</th>
                  <th className="pr-3 text-right">{t('Thu hộ')}</th>
                  <th className="pr-3 text-right">{t('Phí')}</th>
                  <th className="pr-3 text-right">{t('Phí hoàn')}</th>
                  <th className="pr-3 text-right">{t('Đã trả phí')}</th>
                  <th className="text-right">{t('Thành tiền')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {s.lines.map((l) => {
                  const on = !offOrders.has(l.orderId);
                  return (
                    <tr key={l.orderId} className={on ? '' : 'text-slate-400'}>
                      <td className="py-1.5">
                        <input type="checkbox" checked={on} onChange={() => flip(offOrders, l.orderId, setOffOrders)} aria-label={l.orderCode} />
                      </td>
                      <td className="pr-3">
                        <Link to={`/orders/${l.orderId}`} className="font-semibold text-brand-700 hover:underline">
                          {l.orderCode}
                        </Link>
                        <div className="max-w-48 truncate text-xs text-slate-500">
                          {l.receiverName} · {fmtDateTime(l.closedAt)}
                        </div>
                      </td>
                      <td className="pr-3">
                        <Badge color={ORDER_STATUS_COLORS[l.status]}>{t(ORDER_STATUS_LABELS[l.status])}</Badge>
                      </td>
                      <td className="pr-3 text-right">{l.cod ? fmtVnd(l.cod) : '—'}</td>
                      <td className="pr-3 text-right">{l.fee ? `−${fmtVnd(l.fee)}` : '—'}</td>
                      <td className="pr-3 text-right">{l.returnFee ? `−${fmtVnd(l.returnFee)}` : '—'}</td>
                      <td className="pr-3 text-right">{l.feePaid ? `+${fmtVnd(l.feePaid)}` : '—'}</td>
                      <td className={cx('text-right font-semibold', l.amount < 0 && 'text-red-600')}>{fmtVnd(l.amount)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {s.claims.length > 0 && (
          <div className="mt-3">
            <div className="mb-1 text-sm font-medium text-slate-700">{t('Bồi thường đã chấp nhận')}</div>
            <ul className="divide-y divide-slate-100 text-sm tabular">
              {s.claims.map((k) => {
                const on = !offClaims.has(k.claimId);
                return (
                  <li key={k.claimId} className={cx('flex items-center gap-2 py-1.5', !on && 'text-slate-400')}>
                    <input type="checkbox" checked={on} onChange={() => flip(offClaims, k.claimId, setOffClaims)} aria-label={k.orderCode} />
                    <Link to={`/orders/${k.orderId}`} className="font-semibold text-brand-700 hover:underline">
                      {k.orderCode}
                    </Link>
                    <span className="text-slate-500">{t(CLAIM_KIND_LABELS[k.kind])}</span>
                    <span className="ml-auto font-semibold">+{fmtVnd(k.amount)}</span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
        {s.waiting.length > 0 && (
          <div className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
            <div className="mb-1 font-medium">{t('Đơn chưa đối soát được')}</div>
            <ul className="space-y-0.5 text-xs">
              {s.waiting.map((w) => (
                <li key={w.orderId} className="flex gap-2">
                  <Link to={`/orders/${w.orderId}`} className="font-semibold underline">
                    {w.orderCode}
                  </Link>
                  <span>{t(WHY_LABELS[w.why])}</span>
                  <span className="ml-auto tabular">{fmtVnd(w.amount)}</span>
                </li>
              ))}
            </ul>
            <div className="mt-1 text-xs">
              {t('Tài xế nộp tiền ở màn')}{' '}
              <Link to="/cod" className="underline">
                {t('Đối soát tài xế')}
              </Link>
              {', '}
              {t('khiếu nại xử lý ở màn')}{' '}
              <Link to="/claims" className="underline">
                {t('Khiếu nại')}
              </Link>
              .
            </div>
          </div>
        )}
      </div>

      <div data-tour="payouts-confirm" className="mt-4 grid gap-3 border-t border-slate-100 pt-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <Field label={t('Cách trả')}>
          <Select value={method} onChange={(e) => setMethod(e.target.value as PayMethod)}>
            {PAY_METHODS.map((m) => (
              <option key={m} value={m}>
                {t(PAY_METHOD_LABELS[m])}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('Ghi chú')}>
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('Mã giao dịch chuyển khoản…')} />
        </Field>
        <div className="text-right">
          <div className="mb-1 text-xs text-slate-500">
            {amount >= 0 ? t('Trả người gửi') : t('Người gửi nộp')} · {t('{n} đơn', { n: lines.length })}
          </div>
          <Button onClick={() => void submit()} loading={busy} disabled={!lines.length && !claims.length}>
            {t('Xác nhận đối soát {n}', { n: fmtVnd(Math.abs(amount)) })}
          </Button>
        </div>
      </div>
      <p className="mt-2 text-xs text-slate-500">{t('Xác nhận xong tự ghi phiếu chi (hoặc phiếu thu nếu người gửi nộp) vào sổ thu chi; các đơn đã đối soát được khóa, điều chỉnh sau bằng khiếu nại.')}</p>
    </Card>
  );
}

function PayoutDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const q = useQuery({ queryKey: ['payout', id], queryFn: () => api.get<PayoutDetailDto>(`/payouts/${id}`) });
  const p = q.data;
  return (
    <Modal
      open
      onClose={onClose}
      wide
      title={p ? t('Đối soát {code}', { code: p.code }) : t('Đối soát')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('Đóng')}
          </Button>
          <Button onClick={() => void printPayout(id)} disabled={!p}>
            <Printer size={16} /> {t('In bảng kê')}
          </Button>
        </>
      }
    >
      {!p ? (
        <Loading />
      ) : (
        <div className="space-y-3 text-sm">
          <div className="grid gap-2 sm:grid-cols-2">
            <div>
              <div className="font-semibold">{p.name}</div>
              <div className="text-slate-500">{p.phone}</div>
              <div className="text-slate-500">{p.bank || t('Chưa khai tài khoản ngân hàng')}</div>
            </div>
            {p.method === 'transfer' && (
              <div className="sm:col-span-2">
                <PayoutQr bank={p.bankInfo} amount={p.amount} note={p.code} show />
              </div>
            )}
            <div className="sm:text-right">
              <div>
                {fmtDate(p.day)} · {t(PAY_METHOD_LABELS[p.method])}
              </div>
              <div className="text-slate-500">
                {p.by} · {fmtDateTime(p.at)}
              </div>
              {p.note && <div className="text-slate-500">{p.note}</div>}
            </div>
          </div>
          <table className="w-full tabular">
            <thead className="text-left text-xs text-slate-500">
              <tr>
                <th className="py-1 pr-3">{t('Đơn')}</th>
                <th className="pr-3">{t('Trạng thái')}</th>
                <th className="pr-3 text-right">{t('Thu hộ')}</th>
                <th className="pr-3 text-right">{t('Phí')}</th>
                <th className="pr-3 text-right">{t('Phí hoàn')}</th>
                <th className="pr-3 text-right">{t('Đã trả phí')}</th>
                <th className="text-right">{t('Thành tiền')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {p.lines.map((l) => (
                <tr key={l.orderId}>
                  <td className="py-1.5 pr-3">
                    <Link to={`/orders/${l.orderId}`} className="font-semibold text-brand-700 hover:underline" onClick={onClose}>
                      {l.orderCode}
                    </Link>
                    <div className="text-xs text-slate-500">{l.receiverName}</div>
                  </td>
                  <td className="pr-3">
                    <Badge color={ORDER_STATUS_COLORS[l.status]}>{t(ORDER_STATUS_LABELS[l.status])}</Badge>
                  </td>
                  <td className="pr-3 text-right">{l.cod ? fmtVnd(l.cod) : '—'}</td>
                  <td className="pr-3 text-right">{l.fee ? `−${fmtVnd(l.fee)}` : '—'}</td>
                  <td className="pr-3 text-right">{l.returnFee ? `−${fmtVnd(l.returnFee)}` : '—'}</td>
                  <td className="pr-3 text-right">{l.feePaid ? `+${fmtVnd(l.feePaid)}` : '—'}</td>
                  <td className={cx('text-right font-semibold', l.amount < 0 && 'text-red-600')}>{fmtVnd(l.amount)}</td>
                </tr>
              ))}
              {p.claims.map((k) => (
                <tr key={k.claimId}>
                  <td className="py-1.5 pr-3">
                    <Link to={`/orders/${k.orderId}`} className="font-semibold text-brand-700 hover:underline" onClick={onClose}>
                      {k.orderCode}
                    </Link>
                  </td>
                  <td className="pr-3" colSpan={5}>
                    {t('Bồi thường')}: {t(CLAIM_KIND_LABELS[k.kind])}
                  </td>
                  <td className="text-right font-semibold">+{fmtVnd(k.amount)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t-2 border-slate-200 font-semibold">
              <tr>
                <td className="py-2 pr-3" colSpan={6}>
                  {p.amount >= 0 ? t('Đã trả người gửi') : t('Người gửi đã nộp')}
                </td>
                <td className={cx('text-right text-base', p.amount < 0 && 'text-red-600')}>{fmtVnd(Math.abs(p.amount))}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </Modal>
  );
}

/** Mã VietQR để chuyển trả cho người gửi: quét bằng ứng dụng ngân hàng, đã điền sẵn tài khoản, số tiền và nội dung (BR-35). */
function PayoutQr({ bank, amount, note, show }: { bank: PayoutSenderDto['bankInfo']; amount: number; note: string; show: boolean }) {
  if (!show || amount <= 0 || !bank) return null;
  const qr = payoutVietQr(bank, amount, note);
  if (!qr)
    return (
      <p className="mb-3 text-xs text-slate-500">
        {bank.bin ? t('Số tài khoản chưa hợp lệ nên chưa tạo được mã VietQR.') : t('Chưa nhận ra ngân hàng của người gửi: chọn ngân hàng trong hồ sơ người gửi để tạo mã VietQR.')}
      </p>
    );
  return (
    <div className="mb-3 flex items-center gap-3 rounded-lg border border-slate-200 p-2" data-testid="payout-qr">
      <QrImage text={qr} size={132} />
      <div className="text-xs text-slate-600">
        <div className="font-medium text-slate-800">{t('Quét VietQR để chuyển {n}', { n: fmtVnd(amount) })}</div>
        <div>{[bank.bankName, bank.accountNo, bank.accountName].filter(Boolean).join(' · ')}</div>
        <div>{t('Nội dung: {s}', { s: note })}</div>
      </div>
    </div>
  );
}
