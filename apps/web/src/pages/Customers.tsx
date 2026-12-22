// SPDX-License-Identifier: GPL-3.0-or-later
// Người gửi: tìm theo số điện thoại hoặc tên, địa chỉ lấy hàng, tài khoản nhận tiền thu hộ (BR-35), lịch sử đơn,
// tiền đang chờ đối soát và đã chuyển trả.
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Search, UserRound, X } from 'lucide-react';
import { ORDER_STATUS_COLORS, ORDER_STATUS_LABELS, VN_BANKS, type CustomerDto, type OrderListItemDto } from '@delivery/shared';
import { Link } from 'react-router';
import { api, errMsg } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { fmtDateTime, fmtVnd } from '../lib/format.ts';
import { toast } from '../lib/store.ts';
import { Badge, Button, Card, Empty, Field, Input, Loading, Modal, PageHeader, Select, Textarea, cx } from '../components/ui.tsx';

function useDebounced<T>(v: T, ms = 250): T {
  const [d, setD] = useState(v);
  useEffect(() => {
    const h = setTimeout(() => setD(v), ms);
    return () => clearTimeout(h);
  }, [v, ms]);
  return d;
}

export const useCustomerSearch = (q: string, enabled = true) => {
  const dq = useDebounced(q.trim());
  return useQuery({ queryKey: ['customers', dq], queryFn: () => api.get<CustomerDto[]>(`/customers?q=${encodeURIComponent(dq)}`), enabled });
};

export default function Customers() {
  const [q, setQ] = useState('');
  const list = useCustomerSearch(q);
  const [open, setOpen] = useState<string | 'new' | null>(null);
  return (
    <div>
      <PageHeader
        title={t('Người gửi')}
        subtitle={t('Người gửi tự lưu khi nhận đơn. Mở người gửi để xem địa chỉ lấy hàng, tài khoản nhận tiền thu hộ, lịch sử đơn.')}
        actions={
          <Button onClick={() => setOpen('new')}>
            <Plus size={16} /> {t('Thêm người gửi')}
          </Button>
        }
      />
      <div data-tour="customers-search" className="relative mb-4 max-w-md">
        <Search size={16} className="absolute left-3 top-3 text-slate-400" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Tìm số điện thoại, tên hoặc địa chỉ')} className="pl-9" inputMode="search" />
      </div>
      <div data-tour="customers-list">
        <Card>
          {!list.data ? (
            <Loading />
          ) : list.data.length === 0 ? (
            <Empty icon={<UserRound size={32} />} title={q ? t('Không tìm thấy người gửi') : t('Chưa có người gửi')} />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm tabular">
                <thead className="text-left text-xs text-slate-500">
                  <tr>
                    <th className="py-1 pr-3">{t('Người gửi')}</th>
                    <th className="pr-3">{t('Số điện thoại, địa chỉ')}</th>
                    <th className="pr-3 text-right">{t('Số đơn')}</th>
                    <th className="pr-3 text-right">{t('Thành công')}</th>
                    <th className="pr-3 text-right">{t('Hoàn')}</th>
                    <th className="pr-3 text-right">{t('Chờ đối soát')}</th>
                    <th className="pr-3">{t('Đơn gần nhất')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {list.data.map((c) => (
                    <tr key={c.id} className="cursor-pointer hover:bg-slate-50" onClick={() => setOpen(c.id)}>
                      <td className="py-2 pr-3 font-medium">
                        {c.name || t('(chưa có tên)')}
                        {c.note && <div className="max-w-sm truncate text-xs font-normal text-slate-500">{c.note}</div>}
                      </td>
                      <td className="pr-3 font-mono text-xs">
                        {c.phone}
                        {c.address && <div className="max-w-xs truncate font-sans text-slate-500">{c.address}</div>}
                      </td>
                      <td className="pr-3 text-right">{c.orders}</td>
                      <td className="pr-3 text-right">{c.delivered}</td>
                      <td className={cx('pr-3 text-right', c.returned > 0 && 'text-amber-700')}>{c.returned}</td>
                      <td className={cx('pr-3 text-right font-semibold', c.unsettled < 0 && 'text-red-600')}>{c.unsettled ? fmtVnd(c.unsettled) : '—'}</td>
                      <td className="pr-3 text-slate-500">{c.lastOrderAt ? fmtDateTime(c.lastOrderAt) : ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
      {open && <CustomerDialog id={open === 'new' ? null : open} onClose={() => setOpen(null)} />}
    </div>
  );
}

type Form = { name: string; phone: string; address: string; bankBin: string; bankName: string; bankAccountNo: string; bankAccountName: string; note: string };

export function CustomerDialog({ id, initial, onClose, onSaved }: { id: string | null; initial?: { name?: string; phone?: string }; onClose: () => void; onSaved?: (c: CustomerDto) => void }) {
  const qc = useQueryClient();
  const d = useQuery({ queryKey: ['customer', id], queryFn: () => api.get<CustomerDto & { recent: OrderListItemDto[] }>(`/customers/${id}`), enabled: !!id });
  const [f, setF] = useState<Form>({ name: initial?.name ?? '', phone: initial?.phone ?? '', address: '', bankBin: '', bankName: '', bankAccountNo: '', bankAccountName: '', note: '' });
  const [busy, setBusy] = useState(false);
  const [otherBank, setOtherBank] = useState(false);
  const knownBank = VN_BANKS.some((b) => b.bin === f.bankBin);
  const showOther = !knownBank && (otherBank || !!f.bankBin || !!f.bankName);
  useEffect(() => {
    if (d.data)
      setF({
        name: d.data.name,
        phone: d.data.phone,
        address: d.data.address,
        // Dữ liệu cũ một chuỗi: hiện theo các trường đã tách (máy chủ đọc và tách sẵn)
        bankBin: d.data.bank?.bin ?? d.data.bankBin,
        bankName: d.data.bank?.bankName ?? d.data.bankName,
        bankAccountNo: d.data.bank?.accountNo ?? d.data.bankAccountNo,
        bankAccountName: d.data.bank?.accountName ?? d.data.bankAccountName,
        note: d.data.note,
      });
  }, [d.data]);
  const save = async () => {
    setBusy(true);
    try {
      const c = id ? await api.put<CustomerDto>(`/customers/${id}`, f) : await api.post<CustomerDto>('/customers', f);
      toast(t('Đã lưu'));
      void qc.invalidateQueries({ queryKey: ['customers'] });
      void qc.invalidateQueries({ queryKey: ['customer', id] });
      void qc.invalidateQueries({ queryKey: ['payouts'] });
      onSaved?.(c);
      onClose();
    } catch (e) {
      toast(errMsg(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  if (id && !d.data) return null;
  const c = d.data;
  return (
    <Modal
      open
      onClose={onClose}
      wide={!!id}
      title={id ? f.name || f.phone : t('Thêm người gửi')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('Đóng')}
          </Button>
          <Button onClick={save} loading={busy} disabled={!f.name.trim() && !f.phone.trim()}>
            {t('Lưu')}
          </Button>
        </>
      }
    >
      <div className={cx('grid gap-5', id && 'lg:grid-cols-[340px_1fr]')}>
        <div className="space-y-3">
          <Field label={t('Số điện thoại')}>
            <Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} inputMode="tel" autoFocus={!id} />
          </Field>
          <Field label={t('Tên người gửi, tên cửa hàng')}>
            <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
          </Field>
          <Field label={t('Địa chỉ lấy hàng')}>
            <Input value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} />
          </Field>
          <div className="space-y-3 rounded-lg border border-slate-200 p-3">
            <div className="text-sm font-medium text-slate-700">{t('Tài khoản nhận tiền thu hộ')}</div>
            <Field label={t('Ngân hàng')} hint={t('Chọn trong danh sách để tạo được mã VietQR khi chuyển trả; ngân hàng khác thì chọn Khác và nhập mã BIN.')}>
              <Select
                value={knownBank ? f.bankBin : showOther ? 'other' : ''}
                onChange={(e) => {
                  const v = e.target.value;
                  const b = VN_BANKS.find((x) => x.bin === v);
                  setOtherBank(v === 'other');
                  setF({ ...f, bankBin: b ? b.bin : '', bankName: b ? b.name : '' });
                }}
              >
                <option value="">{t('Chưa chọn')}</option>
                {VN_BANKS.map((b) => (
                  <option key={b.bin} value={b.bin}>
                    {b.name}
                  </option>
                ))}
                <option value="other">{t('Khác')}</option>
              </Select>
            </Field>
            {showOther && (
              <div className="grid grid-cols-2 gap-2">
                <Field label={t('Tên ngân hàng')}>
                  <Input value={f.bankName} onChange={(e) => setF({ ...f, bankName: e.target.value })} />
                </Field>
                <Field label={t('Mã BIN (6 số)')}>
                  <Input value={f.bankBin} onChange={(e) => setF({ ...f, bankBin: e.target.value.replace(/\D/g, '').slice(0, 6) })} inputMode="numeric" />
                </Field>
              </div>
            )}
            <Field label={t('Số tài khoản')}>
              <Input value={f.bankAccountNo} onChange={(e) => setF({ ...f, bankAccountNo: e.target.value.replace(/[\s.]/g, '') })} inputMode="numeric" />
            </Field>
            <Field label={t('Tên chủ tài khoản')}>
              <Input value={f.bankAccountName} onChange={(e) => setF({ ...f, bankAccountName: e.target.value.toUpperCase() })} />
            </Field>
            <p className="text-xs text-slate-500">{t('Dùng khi đối soát chuyển trả tiền thu hộ cho người gửi.')}</p>
          </div>
          <Field label={t('Ghi chú')} hint={t('Ví dụ: hẹn giờ lấy hàng, hàng dễ vỡ, liên hệ qua tin nhắn')}>
            <Textarea rows={3} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
          </Field>
        </div>
        {c && (
          <div>
            <div className="mb-4 grid grid-cols-2 gap-2 text-sm sm:grid-cols-3">
              <Stat label={t('Số đơn')} value={String(c.orders)} />
              <Stat label={t('Giao thành công')} value={String(c.delivered)} />
              <Stat label={t('Đã hoàn')} value={String(c.returned)} />
              <Stat label={t('Chờ đối soát')} value={fmtVnd(c.unsettled)} tone={c.unsettled < 0 ? 'red' : undefined} />
              <Stat label={t('Đã chuyển trả')} value={fmtVnd(c.paidOut)} />
              <Stat label={t('Đơn gần nhất')} value={c.lastOrderAt ? fmtDateTime(c.lastOrderAt) : '—'} />
            </div>
            <h4 className="mb-2 text-sm font-semibold text-slate-500">{t('Đơn gần đây')}</h4>
            {c.recent.length === 0 ? (
              <p className="text-sm text-slate-500">{t('Chưa có đơn nào.')}</p>
            ) : (
              <ul className="divide-y divide-slate-100 text-sm">
                {c.recent.map((o) => (
                  <li key={o.id}>
                    <Link to={`/orders/${o.id}`} className="flex flex-wrap items-center gap-3 py-2 hover:bg-slate-50" onClick={onClose}>
                      <span className="w-28 shrink-0 text-slate-500">{fmtDateTime(o.createdAt)}</span>
                      <span className="min-w-0 flex-1">
                        <b className="font-semibold">{o.code}</b> · {o.receiverName}
                        <span className="block truncate text-xs text-slate-500">{o.receiverAddress}</span>
                      </span>
                      <Badge color={ORDER_STATUS_COLORS[o.status]}>{t(ORDER_STATUS_LABELS[o.status])}</Badge>
                      <span className="w-24 text-right font-semibold tabular">{o.cod ? fmtVnd(o.cod) : '—'}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: 'red' }) {
  return (
    <div className="rounded-lg bg-slate-50 p-2">
      <div className="text-xs text-slate-500">{label}</div>
      <div className={cx('font-bold tabular', tone === 'red' && 'text-red-600')}>{value}</div>
    </div>
  );
}

/** Ô chọn người gửi trên đơn: gõ số điện thoại, chọn người gửi có sẵn hoặc thêm nhanh. */
export function CustomerPicker({ value, onChange }: { value: { id: string; name: string; phone: string } | null; onChange: (c: { id: string; name: string; phone: string } | null) => void }) {
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);
  const res = useCustomerSearch(q, q.trim().length >= 3);
  if (value)
    return (
      <div className="flex items-center gap-2 rounded-lg bg-white px-3 py-2 text-sm shadow-sm">
        <UserRound size={16} className="text-brand-600" />
        <span className="flex-1">
          <b>{value.name || t('(chưa có tên)')}</b> <span className="text-slate-500">{value.phone}</span>
        </span>
        <button className="rounded p-1 text-slate-400 hover:bg-slate-100" onClick={() => onChange(null)} aria-label={t('Bỏ chọn người gửi')}>
          <X size={14} />
        </button>
      </div>
    );
  const digits = q.replace(/\D/g, '');
  return (
    <div>
      <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Số điện thoại hoặc tên người gửi')} inputMode="tel" className="h-9" />
      {q.trim().length >= 3 && res.data && (
        <ul className="mt-1 divide-y divide-slate-100 rounded-lg bg-white text-sm shadow-sm">
          {res.data.slice(0, 5).map((c) => (
            <li key={c.id}>
              <button type="button" className="flex w-full gap-2 px-3 py-2 text-left hover:bg-slate-50" onClick={() => onChange({ id: c.id, name: c.name, phone: c.phone })}>
                <span className="flex-1 font-medium">{c.name || t('(chưa có tên)')}</span>
                <span className="text-slate-500">{c.phone}</span>
              </button>
            </li>
          ))}
          <li>
            <button type="button" className="w-full px-3 py-2 text-left text-brand-700 hover:bg-slate-50" onClick={() => setAdding(true)}>
              + {t('Thêm người gửi mới')} {digits.length >= 8 && digits}
            </button>
          </li>
        </ul>
      )}
      {adding && (
        <CustomerDialog
          id={null}
          initial={digits.length >= 3 ? { phone: digits } : { name: q }}
          onClose={() => setAdding(false)}
          onSaved={(c) => {
            onChange({ id: c.id, name: c.name, phone: c.phone });
            setQ('');
          }}
        />
      )}
    </div>
  );
}
