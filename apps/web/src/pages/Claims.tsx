// SPDX-License-Identifier: GPL-3.0-or-later
// KHIẾU NẠI, HỎNG, THẤT LẠC (BR-37): danh sách theo trạng thái, quyết định chấp nhận bồi thường hoặc từ chối.
// Bồi thường tối đa = giá trị hàng người gửi khai; không khai thì theo mức tối đa trong Cài đặt.
// Có thể trừ một phần vào tiền công người chịu trách nhiệm (ghi khoản phạt). Quyết định cần quyền order.price.
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { ShieldAlert } from 'lucide-react';
import { CLAIM_KIND_LABELS, CLAIM_STATE_LABELS, type ClaimDto, type ClaimState, type OrderDto, type ShopDto, type StaffDto } from '@delivery/shared';
import { api } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { fmtDateTime, fmtVnd } from '../lib/format.ts';
import { useAct } from '../lib/act.ts';
import { useApp } from '../lib/store.ts';
import { Badge, Button, Card, Empty, Field, Input, Loading, Modal, PageHeader, Select, Tabs, cx } from '../components/ui.tsx';

type Filter = ClaimState | 'all';
const STATE_COLORS: Record<ClaimState, string> = { open: 'amber', accepted: 'emerald', rejected: 'slate' };

export default function Claims() {
  const can = useApp((s) => s.can);
  const [state, setState] = useState<Filter>('open');
  const q = useQuery({ queryKey: ['claims', state], queryFn: () => api.get<ClaimDto[]>(`/claims?state=${state}`) });
  const [decide, setDecide] = useState<ClaimDto | null>(null);
  const canDecide = can('order.price');
  const list = q.data ?? [];
  return (
    <div>
      <PageHeader title={t('Khiếu nại, bồi thường')} subtitle={t('Hàng hỏng, thất lạc và khiếu nại khác của người gửi. Ghi khiếu nại ở màn chi tiết đơn.')} />
      <div className="mb-3 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">
        {t('Bồi thường tối đa bằng giá trị hàng người gửi khai trên đơn; đơn không khai giá trị thì tối đa theo mức trong Cài đặt. Đơn còn khiếu nại chờ xử lý thì chưa đối soát người gửi được.')}
      </div>
      <div data-tour="claims-filter">
        <Tabs
          value={state}
          onChange={setState}
          items={[
            { id: 'open', label: t(CLAIM_STATE_LABELS.open) },
            { id: 'accepted', label: t(CLAIM_STATE_LABELS.accepted) },
            { id: 'rejected', label: t(CLAIM_STATE_LABELS.rejected) },
            { id: 'all', label: t('Tất cả') },
          ]}
        />
      </div>
      <div data-tour="claims-list">
        <Card>
          {!q.data ? (
            <Loading />
          ) : !list.length ? (
            <Empty icon={<ShieldAlert size={28} />} title={state === 'open' ? t('Không có khiếu nại nào chờ xử lý') : t('Không có khiếu nại nào')} />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm tabular">
                <thead className="text-left text-xs text-slate-500">
                  <tr>
                    <th className="py-1 pr-3">{t('Ngày ghi')}</th>
                    <th className="pr-3">{t('Đơn')}</th>
                    <th className="pr-3">{t('Loại')}</th>
                    <th className="pr-3">{t('Mô tả')}</th>
                    <th className="pr-3 text-right">{t('Đề nghị')}</th>
                    <th className="pr-3">{t('Trạng thái')}</th>
                    <th className="pr-3 text-right">{t('Bồi thường')}</th>
                    <th />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {list.map((k) => (
                    <tr key={k.id} className="align-top">
                      <td className="whitespace-nowrap py-2 pr-3 text-slate-500">
                        {fmtDateTime(k.at)}
                        {k.by && <div className="text-xs text-slate-400">{k.by}</div>}
                      </td>
                      <td className="pr-3">
                        <Link to={`/orders/${k.orderId}`} className="font-semibold text-brand-700 hover:underline">
                          {k.orderCode}
                        </Link>
                        <div className="text-xs text-slate-500">{k.senderName}</div>
                        {k.parcelCode && <div className="text-xs text-slate-400">{t('Kiện {code}', { code: k.parcelCode })}</div>}
                      </td>
                      <td className="whitespace-nowrap pr-3">{t(CLAIM_KIND_LABELS[k.kind])}</td>
                      <td className="max-w-xs pr-3">
                        {k.description}
                        {k.reason && <div className="text-xs text-slate-500">{t('Lý do quyết định: {r}', { r: k.reason })}</div>}
                      </td>
                      <td className="pr-3 text-right">{k.requested ? fmtVnd(k.requested) : '—'}</td>
                      <td className="pr-3">
                        <Badge color={STATE_COLORS[k.state]}>{t(CLAIM_STATE_LABELS[k.state])}</Badge>
                        {k.settled && <div className="mt-0.5 text-xs text-slate-400">{t('Đã đối soát')}</div>}
                        {k.decidedAt && (
                          <div className="mt-0.5 text-xs text-slate-400">
                            {k.decidedBy} · {fmtDateTime(k.decidedAt)}
                          </div>
                        )}
                      </td>
                      <td className="pr-3 text-right">
                        {k.state === 'accepted' ? <b className="font-semibold">{fmtVnd(k.amount)}</b> : '—'}
                        {k.deductAmount > 0 && (
                          <div className="text-xs text-slate-500">{t('trừ {n} của {name}', { n: fmtVnd(k.deductAmount), name: k.responsibleName ?? '' })}</div>
                        )}
                      </td>
                      <td className="text-right">
                        {k.state === 'open' && canDecide && (
                          <Button size="xs" onClick={() => setDecide(k)}>
                            {t('Quyết định')}
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {!canDecide && state === 'open' && list.length > 0 && <p className="mt-3 text-xs text-slate-500">{t('Quyết định bồi thường cần quyền sửa phí và bồi thường (quản lý).')}</p>}
        </Card>
      </div>
      {decide && <DecideDialog k={decide} onClose={() => setDecide(null)} />}
    </div>
  );
}

function DecideDialog({ k, onClose }: { k: ClaimDto; onClose: () => void }) {
  const order = useQuery({ queryKey: ['order', k.orderId], queryFn: () => api.get<OrderDto>(`/orders/${k.orderId}`) });
  const shop = useQuery({ queryKey: ['shop'], queryFn: () => api.get<ShopDto>('/shop') });
  const staff = useQuery({ queryKey: ['staff'], queryFn: () => api.get<StaffDto[]>('/staff') });
  const [decision, setDecision] = useState<'accepted' | 'rejected'>('accepted');
  const [amount, setAmount] = useState(k.requested);
  const [staffId, setStaffId] = useState('');
  const [deduct, setDeduct] = useState(0);
  const [reason, setReason] = useState('');
  const { busy, run } = useAct([['claims'], ['order'], ['orders'], ['payouts'], ['payroll'], ['report'], ['customer']]);
  const declared = order.data?.declaredValue ?? 0;
  const cap = declared > 0 ? declared : (shop.data?.maxCompensation ?? null);
  const over = decision === 'accepted' && cap !== null && amount > cap;
  const badDeduct = decision === 'accepted' && (deduct > amount || (deduct > 0 && !staffId));
  const save = async () => {
    const body = {
      from: k.state,
      decision,
      amount: decision === 'accepted' ? amount : 0,
      responsibleStaffId: decision === 'accepted' && staffId ? staffId : null,
      deductAmount: decision === 'accepted' ? deduct : 0,
      reason,
    };
    if (await run('d', () => api.post<ClaimDto>(`/claims/${k.id}/decide`, body), t('Đã lưu quyết định'))) onClose();
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={t('Khiếu nại đơn {code}', { code: k.orderCode })}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('Hủy')}
          </Button>
          <Button variant={decision === 'rejected' ? 'danger' : 'primary'} onClick={() => void save()} loading={busy === 'd'} disabled={!reason.trim() || over || badDeduct}>
            {decision === 'accepted' ? t('Chấp nhận bồi thường {n}', { n: fmtVnd(amount) }) : t('Từ chối khiếu nại')}
          </Button>
        </>
      }
    >
      <div className="space-y-3 text-sm">
        <div className="rounded-lg bg-slate-50 px-3 py-2">
          <div className="font-medium">
            {t(CLAIM_KIND_LABELS[k.kind])} · {k.senderName}
          </div>
          <div className="text-slate-600">{k.description}</div>
          {k.requested > 0 && <div className="text-slate-500">{t('Người gửi đề nghị {n}', { n: fmtVnd(k.requested) })}</div>}
          <div className="mt-1 text-xs text-slate-500">
            {order.data
              ? declared > 0
                ? t('Giá trị hàng khai: {n}. Bồi thường tối đa bằng số này.', { n: fmtVnd(declared) })
                : t('Đơn không khai giá trị hàng: bồi thường tối đa {n} theo Cài đặt.', { n: shop.data ? fmtVnd(shop.data.maxCompensation) : '…' })
              : t('Đang tải thông tin đơn…')}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {(['accepted', 'rejected'] as const).map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setDecision(d)}
              className={cx('h-10 rounded-md border-2 text-sm font-semibold', decision === d ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-200 text-slate-700')}
            >
              {d === 'accepted' ? t('Chấp nhận bồi thường') : t('Từ chối')}
            </button>
          ))}
        </div>
        {decision === 'accepted' && (
          <>
            <Field label={t('Số tiền bồi thường (đồng)')} hint={over && cap !== null ? <span className="text-red-600">{t('Vượt mức tối đa {n}', { n: fmtVnd(cap) })}</span> : undefined}>
              <Input type="number" min={0} step={1000} value={amount || ''} onChange={(e) => setAmount(Math.max(0, Math.round(Number(e.target.value) || 0)))} autoFocus />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t('Người chịu trách nhiệm')}>
                <Select value={staffId} onChange={(e) => setStaffId(e.target.value)}>
                  <option value="">{t('Không ai')}</option>
                  {(staff.data ?? [])
                    .filter((s) => s.active)
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                </Select>
              </Field>
              <Field label={t('Trừ vào tiền công (đồng)')} hint={deduct > amount ? <span className="text-red-600">{t('Không lớn hơn tiền bồi thường')}</span> : undefined}>
                <Input type="number" min={0} step={1000} value={deduct || ''} disabled={!staffId} onChange={(e) => setDeduct(Math.max(0, Math.round(Number(e.target.value) || 0)))} />
              </Field>
            </div>
            <p className="text-xs text-slate-500">
              {t('Tiền bồi thường cộng vào lần đối soát người gửi kế tiếp. Phần trừ tiền công ghi thành khoản phạt của người chịu trách nhiệm.')}
              {k.kind === 'loss' && ` ${t('Thất lạc: kiện được ghi thất lạc; mất hết kiện thì đơn chuyển Thất lạc.')}`}
            </p>
          </>
        )}
        <Field label={t('Lý do quyết định (bắt buộc)')}>
          <Input value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}
