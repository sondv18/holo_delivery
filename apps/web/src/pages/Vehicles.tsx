// SPDX-License-Identifier: GPL-3.0-or-later
// Xe giao hàng: tên, loại (xe máy, xe tải nhỏ, xe tải), biển số, tải trọng, định mức nhiên liệu. Tải trọng dùng để
// cảnh báo khi hàng trên chuyến nặng hơn; định mức nhiên liệu và công suất xe xem ở báo cáo (BR-30, BR-36, BR-41).
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bike, Plus, Truck } from 'lucide-react';
import { VEHICLE_KINDS, VEHICLE_KIND_LABELS, type VehicleDto, type VehicleKind } from '@delivery/shared';
import { api, errMsg } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { toast } from '../lib/store.ts';
import { Badge, Button, Card, Field, Input, Loading, Modal, Select, Switch } from '../components/ui.tsx';

type Draft = Omit<VehicleDto, 'id'>;
const blank: Draft = { name: '', kind: 'motorbike', plate: '', payloadKg: 100, fuelPer100km: 2, note: '', sort: 0, active: true };

export default function Vehicles() {
  const q = useQuery({ queryKey: ['vehicles'], queryFn: () => api.get<VehicleDto[]>('/vehicles') });
  const qc = useQueryClient();
  const [edit, setEdit] = useState<VehicleDto | 'new' | null>(null);
  const toggle = async (v: VehicleDto, active: boolean) => {
    try {
      const { id: _id, ...body } = v;
      await api.put(`/vehicles/${v.id}`, { ...body, active });
      toast(active ? t('Đã bật {name}', { name: v.name }) : t('Đã tắt {name}', { name: v.name }));
    } catch (e) {
      toast(errMsg(e), 'error');
    }
    void qc.invalidateQueries({ queryKey: ['vehicles'] });
  };
  const list = q.data ?? [];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-slate-900">{t('Xe giao hàng')}</h1>
        <Button data-tour="vehicles-add" onClick={() => setEdit('new')}>
          <Plus size={16} /> {t('Thêm xe')}
        </Button>
      </div>
      <div data-tour="vehicles-list">
      <Card>
        <p className="mb-3 text-sm text-slate-500">
          {t('Tải trọng dùng để cảnh báo khi tổng trọng lượng đơn trên chuyến vượt sức chở của xe. Định mức nhiên liệu dùng để so với nhiên liệu tài xế khai trong báo cáo công suất xe. Tài xế đi xe riêng thì không cần khai xe.')}
        </p>
        {!q.data ? (
          <Loading />
        ) : list.length === 0 ? (
          <p className="text-sm text-slate-500">{t('Chưa có xe nào. Thêm xe để xếp chuyến giao.')}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-slate-500">
                <tr>
                  <th className="py-2 pr-3 font-medium">{t('Xe')}</th>
                  <th className="py-2 pr-3 font-medium">{t('Loại')}</th>
                  <th className="py-2 pr-3 font-medium">{t('Biển số')}</th>
                  <th className="py-2 pr-3 text-right font-medium">{t('Tải trọng')}</th>
                  <th className="py-2 pr-3 text-right font-medium">{t('Nhiên liệu')}</th>
                  <th className="py-2 text-right font-medium">{t('Đang dùng')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {list.map((v) => (
                  <tr key={v.id} className={v.active ? '' : 'text-slate-400'}>
                    <td className="py-2 pr-3">
                      <button className="flex items-center gap-2 text-left font-semibold text-brand-700 hover:underline" onClick={() => setEdit(v)}>
                        {v.kind === 'motorbike' ? <Bike size={16} /> : <Truck size={16} />} {v.name}
                      </button>
                      {v.note && <div className="text-xs text-slate-500">{v.note}</div>}
                    </td>
                    <td className="py-2 pr-3">{t(VEHICLE_KIND_LABELS[v.kind])}</td>
                    <td className="py-2 pr-3">{v.plate ? <Badge>{v.plate}</Badge> : '—'}</td>
                    <td className="py-2 pr-3 text-right">{v.payloadKg ? t('{n} kg', { n: v.payloadKg }) : '—'}</td>
                    <td className="py-2 pr-3 text-right">{v.fuelPer100km ? t('{n} lít/100 km', { n: v.fuelPer100km }) : '—'}</td>
                    <td className="py-2 text-right">
                      <Switch checked={v.active} onChange={(x) => void toggle(v, x)} label={v.name} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      </div>
      {edit && <VehicleDialog v={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
    </div>
  );
}

function VehicleDialog({ v, onClose }: { v: VehicleDto | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState<Draft>(() => (v ? { ...v } : { ...blank }));
  const [busy, setBusy] = useState(false);
  const num = (k: 'payloadKg' | 'fuelPer100km' | 'sort', max: number) => ({
    type: 'number',
    min: 0,
    value: f[k],
    onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: Math.max(0, Math.min(max, Math.round(Number(e.target.value) || 0))) }),
  });
  const save = async () => {
    setBusy(true);
    try {
      const { id: _id, ...body } = { id: '', ...f };
      if (v) await api.put(`/vehicles/${v.id}`, body);
      else await api.post('/vehicles', body);
      toast(t('Đã lưu'));
      void qc.invalidateQueries({ queryKey: ['vehicles'] });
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
      title={v ? t('Sửa xe') : t('Thêm xe')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('Hủy')}
          </Button>
          <Button onClick={() => void save()} loading={busy} disabled={!f.name.trim() || f.payloadKg < 1}>
            {t('Lưu')}
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('Tên xe')}>
          <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder={t('Xe máy số 1, xe tải nhỏ…')} autoFocus />
        </Field>
        <Field label={t('Biển số')}>
          <Input value={f.plate} onChange={(e) => setF({ ...f, plate: e.target.value.toUpperCase() })} />
        </Field>
        <Field label={t('Loại xe')}>
          <Select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as VehicleKind })}>
            {VEHICLE_KINDS.map((k) => (
              <option key={k} value={k}>
                {t(VEHICLE_KIND_LABELS[k])}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('Tải trọng (kg)')}>
          <Input {...num('payloadKg', 100000)} step={10} />
        </Field>
        <Field label={t('Định mức nhiên liệu (lít/100 km)')}>
          <Input {...num('fuelPer100km', 100)} />
        </Field>
        <Field label={t('Thứ tự')}>
          <Input {...num('sort', 100000)} />
        </Field>
        <Field label={t('Ghi chú')} className="sm:col-span-2">
          <Input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder={t('Hạn đăng kiểm, giờ cấm đường…')} />
        </Field>
        <label className="flex items-center gap-2 text-sm sm:col-span-2">
          <input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> {t('Đang dùng')}
        </label>
      </div>
    </Modal>
  );
}
