// SPDX-License-Identifier: GPL-3.0-or-later
// Tuyến giao và bảng phí (BR-04, BR-08): tên, mã in trên tem, phí cơ bản tới mức trọng lượng cơ bản (Cài đặt),
// phí mỗi kg vượt, số giờ cam kết giao. Ai đăng nhập cũng xem được; sửa cần quyền catalog.manage.
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { MapPinned, Plus } from 'lucide-react';
import { toKg, type RouteDto, type ShopDto } from '@delivery/shared';
import { api, errMsg } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { fmtVnd } from '../lib/format.ts';
import { toast, useApp } from '../lib/store.ts';
import { Badge, Button, Card, Empty, Field, Input, Loading, Modal, PageHeader, Switch, Textarea } from '../components/ui.tsx';

type Draft = Omit<RouteDto, 'id'>;
const blank: Draft = { name: '', code: '', note: '', baseFee: 20000, extraPerKg: 5000, slaHours: 24, sort: 0, active: true };
const bodyOf = (r: RouteDto): Draft => {
  const { id: _id, ...body } = r;
  return body;
};

export default function Routes() {
  const can = useApp((s) => s.can)('catalog.manage');
  const q = useQuery({ queryKey: ['routes'], queryFn: () => api.get<RouteDto[]>('/routes') });
  const shop = useQuery({ queryKey: ['shop'], queryFn: () => api.get<ShopDto>('/shop') });
  const qc = useQueryClient();
  const [edit, setEdit] = useState<RouteDto | 'new' | null>(null);
  const toggle = async (r: RouteDto, active: boolean) => {
    qc.setQueryData<RouteDto[]>(['routes'], (old) => old?.map((x) => (x.id === r.id ? { ...x, active } : x)));
    try {
      await api.put(`/routes/${r.id}`, { ...bodyOf(r), active });
      toast(active ? t('Đã bật {name}', { name: r.name }) : t('Đã tắt {name}', { name: r.name }));
    } catch (e) {
      toast(errMsg(e), 'error');
    }
    void qc.invalidateQueries({ queryKey: ['routes'] });
  };
  const s = shop.data;
  const list = q.data ?? [];
  return (
    <div className="space-y-4">
      <PageHeader
        title={t('Tuyến giao')}
        subtitle={t('Mỗi tuyến có bảng phí riêng; đơn được phân tuyến khi vào kho để xếp chuyến.')}
        actions={
          can && (
            <Button data-tour="routes-add" onClick={() => setEdit('new')}>
              <Plus size={16} /> {t('Thêm tuyến')}
            </Button>
          )
        }
      />
      <Card>
        <div className="mb-3 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">
          <div className="font-semibold text-slate-700">{t('Cách tính phí giao')}</div>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            <li>
              {t('Phí giao = phí cơ bản của tuyến (đã gồm tới {kg} kg) + mỗi kg vượt × phí mỗi kg (làm tròn lên kg).', { kg: s ? toKg(s.baseWeightG) : '…' })}
            </li>
            <li>
              {s && s.volumetricDivisor > 0
                ? t('Trọng lượng tính phí lấy số lớn hơn giữa cân thật và quy đổi thể tích: dài × rộng × cao (cm) / {d}.', { d: s.volumetricDivisor })
                : t('Không quy đổi thể tích, tính theo cân thật.')}
            </li>
            <li>{t('Cộng phí thu hộ: {p}‰ tiền thu hộ, tối thiểu {min}.', { p: s?.codFeePermille ?? '…', min: s ? fmtVnd(s.codFeeMin) : '…' })}</li>
            <li>{t('Cộng phụ phí giao nhanh {n} nếu người gửi chọn giao nhanh.', { n: s ? fmtVnd(s.expressFee) : '…' })}</li>
          </ul>
          <div className="mt-1 text-xs text-slate-500">{t('Mức trọng lượng cơ bản, phí thu hộ, phụ phí giao nhanh đổi ở Cài đặt.')}</div>
        </div>
        <div data-tour="routes-list">
          {!q.data ? (
            <Loading />
          ) : list.length === 0 ? (
            <Empty icon={<MapPinned size={32} />} title={t('Chưa có tuyến nào')}>
              {t('Thêm tuyến giao (ví dụ: Nội thành, Ngoại thành) để nhận đơn và tính phí.')}
            </Empty>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm tabular">
                <thead className="text-left text-xs text-slate-500">
                  <tr>
                    <th className="py-2 pr-3 font-medium">{t('Mã')}</th>
                    <th className="py-2 pr-3 font-medium">{t('Tuyến')}</th>
                    <th className="py-2 pr-3 text-right font-medium">{t('Phí cơ bản')}</th>
                    <th className="py-2 pr-3 text-right font-medium">{t('Mỗi kg vượt')}</th>
                    <th className="py-2 pr-3 text-right font-medium">{t('Cam kết giao')}</th>
                    <th className="py-2 text-right font-medium">{t('Đang dùng')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {list.map((r) => (
                    <tr key={r.id} className={r.active ? '' : 'text-slate-400'}>
                      <td className="py-2 pr-3">{r.code ? <Badge color="brand">{r.code}</Badge> : '—'}</td>
                      <td className="py-2 pr-3">
                        {can ? (
                          <button className="text-left font-semibold text-brand-700 hover:underline" onClick={() => setEdit(r)}>
                            {r.name}
                          </button>
                        ) : (
                          <span className="font-semibold">{r.name}</span>
                        )}
                        {r.note && <div className="max-w-md truncate text-xs text-slate-500">{r.note}</div>}
                      </td>
                      <td className="py-2 pr-3 text-right font-semibold">{fmtVnd(r.baseFee)}</td>
                      <td className="py-2 pr-3 text-right">{r.extraPerKg ? fmtVnd(r.extraPerKg) : '—'}</td>
                      <td className="py-2 pr-3 text-right">{r.slaHours ? t('{n} giờ', { n: r.slaHours }) : t('Không cam kết')}</td>
                      <td className="py-2 text-right">
                        <Switch checked={r.active} disabled={!can} onChange={(x) => void toggle(r, x)} label={r.name} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </Card>
      {edit && <RouteDialog r={edit === 'new' ? null : edit} baseKg={s ? toKg(s.baseWeightG) : null} onClose={() => setEdit(null)} />}
    </div>
  );
}

function RouteDialog({ r, baseKg, onClose }: { r: RouteDto | null; baseKg: number | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState<Draft>(() => (r ? bodyOf(r) : { ...blank }));
  const [busy, setBusy] = useState(false);
  const num = (k: 'baseFee' | 'extraPerKg' | 'slaHours' | 'sort', max: number) => ({
    type: 'number',
    min: 0,
    value: f[k],
    onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: Math.max(0, Math.min(max, Math.round(Number(e.target.value) || 0))) }),
  });
  const save = async () => {
    setBusy(true);
    try {
      if (r) await api.put(`/routes/${r.id}`, f);
      else await api.post('/routes', f);
      toast(t('Đã lưu'));
      void qc.invalidateQueries({ queryKey: ['routes'] });
      onClose();
    } catch (e) {
      toast(errMsg(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={r ? t('Sửa tuyến') : t('Thêm tuyến')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('Hủy')}
          </Button>
          <Button onClick={() => void save()} loading={busy} disabled={!f.name.trim()}>
            {t('Lưu')}
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('Tên tuyến')}>
          <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder={t('Nội thành, Ngoại thành…')} autoFocus />
        </Field>
        <Field label={t('Mã tuyến')} hint={t('Mã ngắn in trên tem để phân loại nhanh')}>
          <Input value={f.code} maxLength={10} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} />
        </Field>
        <Field label={t('Phí cơ bản (đồng)')} hint={baseKg !== null ? t('Đã gồm tới {kg} kg', { kg: baseKg }) : undefined}>
          <Input {...num('baseFee', 1_000_000_000)} step={1000} />
        </Field>
        <Field label={t('Phí mỗi kg vượt (đồng)')}>
          <Input {...num('extraPerKg', 1_000_000_000)} step={1000} />
        </Field>
        <Field label={t('Cam kết giao (giờ)')} hint={t('Tính từ lúc hàng vào kho; 0 = không cam kết')}>
          <Input {...num('slaHours', 720)} />
        </Field>
        <Field label={t('Thứ tự')}>
          <Input {...num('sort', 100000)} />
        </Field>
        <Field label={t('Khu vực thuộc tuyến')} className="sm:col-span-2" hint={t('Phường, xã, quận thuộc tuyến để người phân loại tra cứu')}>
          <Textarea rows={2} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
        </Field>
        <label className="flex items-center gap-2 text-sm sm:col-span-2">
          <input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> {t('Đang dùng')}
        </label>
      </div>
    </Modal>
  );
}
