// SPDX-License-Identifier: GPL-3.0-or-later
// ĐỐI SOÁT TÀI XẾ (BR-33, BR-41): tiền mặt tài xế thu hộ khi giao hàng chưa vào két cho tới khi nộp lại;
// chi phí chuyến tài xế ứng (nhiên liệu, phí đường, gửi xe) được hoàn trong cùng lần đối soát. Thực nộp = thu hộ − đã ứng
// (âm: cơ sở trả lại cho tài xế). Số trên màn lệch với máy chủ (vừa có khoản mới) thì báo tải lại.
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { HandCoins } from 'lucide-react';
import { PAY_METHOD_LABELS, TRIP_COST_LABELS, type CodDto } from '@delivery/shared';
import { api } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { fmtAgo, fmtDate, fmtDateTime, fmtVnd } from '../lib/format.ts';
import { useAct } from '../lib/act.ts';
import { newKey } from '../lib/live.ts';
import { Button, Card, Empty, Field, Input, Loading, Modal, PageHeader, cx } from '../components/ui.tsx';

export default function Cod() {
  const q = useQuery({ queryKey: ['cod'], queryFn: () => api.get<CodDto>('/cod') });
  const [remit, setRemit] = useState<CodDto['staff'][number] | null>(null);
  const d = q.data;
  return (
    <div className="space-y-4">
      <PageHeader title={t('Đối soát tài xế')} subtitle={t('Tiền thu hộ tài xế cầm về trừ chi phí chuyến tài xế đã ứng; đối soát xong mới vào két của ngày nộp và mới chuyển trả được cho người gửi')} />
      {!d ? (
        <Loading />
      ) : (
        <div className="grid items-start gap-4 xl:grid-cols-2">
          <div data-tour="cod-list">
            <Card title={t('Chờ đối soát')}>
              {!d.staff.length ? (
                <Empty icon={<HandCoins size={28} />} title={t('Không ai đang giữ tiền thu hộ hay chờ hoàn chi phí')} />
              ) : (
                <ul className="divide-y divide-slate-100 text-sm">
                  {d.staff.map((s) => (
                    <li key={s.staffId} className="py-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold">{s.name}</span>
                        <span className="text-xs text-slate-500">{t('cũ nhất {ago}', { ago: fmtAgo(s.oldestAt) })}</span>
                        <span className={cx('ml-auto font-bold tabular', s.net < 0 && 'text-red-600')}>{s.net >= 0 ? t('Nộp {n}', { n: fmtVnd(s.net) }) : t('Trả lại {n}', { n: fmtVnd(-s.net) })}</span>
                        <Button size="xs" data-tour="cod-remit" onClick={() => setRemit(s)}>
                          {t('Đối soát')}
                        </Button>
                      </div>
                      <div className="mt-0.5 text-xs text-slate-600">
                        {t('Thu hộ {a} ({n} khoản) · đã ứng {b} ({m} khoản)', { a: fmtVnd(s.amount), n: s.count, b: fmtVnd(s.expense), m: s.expenseCount })}
                      </div>
                      <ul className="mt-1 space-y-0.5 pl-3 text-xs text-slate-500">
                        {d.payments
                          .filter((p) => p.staffId === s.staffId)
                          .map((p) => (
                            <li key={p.id} className="flex gap-2">
                              <Link to={`/orders/${p.orderId}`} className="text-brand-700 hover:underline">
                                {p.orderCode}
                              </Link>
                              <span>{fmtDateTime(p.at)}</span>
                              <span>{t(PAY_METHOD_LABELS[p.method])}</span>
                              <span className="ml-auto tabular">+{fmtVnd(p.amount)}</span>
                            </li>
                          ))}
                        {d.costs
                          .filter((c) => c.staffId === s.staffId)
                          .map((c) => (
                            <li key={c.id} className="flex gap-2">
                              <Link to={`/trips/${c.tripId}`} className="text-brand-700 hover:underline">
                                {c.tripCode}
                              </Link>
                              <span>{fmtDateTime(c.at)}</span>
                              <span>
                                {t(TRIP_COST_LABELS[c.kind])}
                                {c.liters > 0 && ` · ${t('{n} lít', { n: c.liters })}`}
                              </span>
                              <span className="ml-auto tabular text-red-600">−{fmtVnd(c.amount)}</span>
                            </li>
                          ))}
                      </ul>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
          <Card title={t('Đã đối soát gần đây')}>
            {!d.remits.length ? (
              <p className="text-sm text-slate-500">{t('Chưa có lần đối soát nào.')}</p>
            ) : (
              <ul className="divide-y divide-slate-100 text-sm">
                {d.remits.map((r) => (
                  <li key={r.id} className="flex flex-wrap gap-2 py-1.5">
                    <span className="w-24 text-xs text-slate-500">{fmtDate(r.day)}</span>
                    <span className="font-medium">{r.name}</span>
                    <span className="text-xs text-slate-500">
                      {t('thu hộ {a} − ứng {b}', { a: fmtVnd(r.cod), b: fmtVnd(r.expense) })}
                      {r.note && ` · ${r.note}`}
                    </span>
                    <span className={cx('ml-auto font-semibold tabular', r.amount < 0 && 'text-red-600')}>{fmtVnd(r.amount)}</span>
                    <span className="w-full text-xs text-slate-400 sm:w-auto">{r.by}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}
      {remit && <RemitDialog s={remit} onClose={() => setRemit(null)} />}
    </div>
  );
}

function RemitDialog({ s, onClose }: { s: CodDto['staff'][number]; onClose: () => void }) {
  const [note, setNote] = useState('');
  const [key] = useState(newKey);
  const { busy, run } = useAct([['cod'], ['cash'], ['report'], ['orders'], ['order'], ['payouts'], ['trips'], ['trip']]);
  return (
    <Modal
      open
      onClose={onClose}
      title={t('Đối soát với {name}', { name: s.name })}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('Đóng')}
          </Button>
          <Button
            loading={busy === 'r'}
            onClick={async () => {
              if (await run('r', () => api.post<CodDto>('/cod/remit', { clientKey: key, staffId: s.staffId, cod: s.amount, expense: s.expense, note }), t('Đã đối soát'))) onClose();
            }}
          >
            {s.net >= 0 ? t('Đã nhận {n}', { n: fmtVnd(s.net) }) : t('Đã trả {n}', { n: fmtVnd(-s.net) })}
          </Button>
        </>
      }
    >
      <dl className="mb-3 space-y-1 text-sm tabular">
        <div className="flex justify-between">
          <dt>{t('Tiền thu hộ tài xế giữ')}</dt>
          <dd className="font-semibold">{fmtVnd(s.amount)}</dd>
        </div>
        <div className="flex justify-between">
          <dt>{t('Chi phí chuyến đã ứng')}</dt>
          <dd className="font-semibold">−{fmtVnd(s.expense)}</dd>
        </div>
        <div className="flex justify-between border-t border-slate-200 pt-1">
          <dt className="font-semibold">{s.net >= 0 ? t('Tài xế nộp vào két') : t('Cơ sở trả lại tài xế')}</dt>
          <dd className="font-bold">{fmtVnd(Math.abs(s.net))}</dd>
        </div>
      </dl>
      <p className="mb-3 text-sm text-slate-600">{t('Đếm đủ tiền mặt và đối chiếu hóa đơn chi phí rồi bấm xác nhận. Số tiền vào sổ quỹ của hôm nay.')}</p>
      <Field label={t('Ghi chú')}>
        <Input value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
    </Modal>
  );
}
