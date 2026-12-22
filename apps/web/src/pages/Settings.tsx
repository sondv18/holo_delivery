// SPDX-License-Identifier: GPL-3.0-or-later
// Cài đặt: 4 tab gọn (cơ sở và phí giao hàng, sao lưu, giao diện, tài khoản). Màn rộng dàn các khối thành nhiều cột; màn hẹp xếp dọc.
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, FileSpreadsheet } from 'lucide-react';
import { VN_BANKS, type ShopDto } from '@delivery/shared';
import { api, download, errMsg } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { toast, useApp } from '../lib/store.ts';
import { Appearance } from '../components/Appearance.tsx';
import { LegalSummary } from '../components/Terms.tsx';
import { OnboardingSettingsCard } from '../onboarding/index.ts';
import { Button, Card, Field, Input, Loading, PageHeader, Select, Switch, Tabs, Textarea } from '../components/ui.tsx';

type Tab = 'shop' | 'backup' | 'appearance' | 'account';
const ALIAS: Record<string, Tab> = { about: 'account' };

export default function Settings() {
  const can = useApp((s) => s.can);
  // Giữ tab trên địa chỉ (?tab=): đổi ngôn ngữ vẽ lại cả ứng dụng nhưng vẫn ở đúng tab
  const [sp, setSp] = useSearchParams();
  const items: { id: Tab; label: string }[] = [
    ...(can('settings.manage')
      ? [
          { id: 'shop' as Tab, label: t('Cơ sở') },
          { id: 'backup' as Tab, label: t('Sao lưu') },
        ]
      : []),
    { id: 'appearance', label: t('Giao diện & ngôn ngữ') },
    { id: 'account', label: t('Tài khoản & điều khoản') },
  ];
  const want = sp.get('tab') ?? '';
  const tab: Tab = items.find((i) => i.id === (ALIAS[want] ?? want))?.id ?? items[0]!.id;
  const setTab = (v: Tab) => setSp({ tab: v }, { replace: true });
  return (
    <div>
      <PageHeader title={t('Cài đặt')} />
      <div data-tour="settings-tabs">
        <Tabs value={tab} onChange={setTab} items={items} />
      </div>
      {tab === 'shop' && <Shop />}
      {tab === 'backup' && <OrdersExcelCard />}
      {tab === 'appearance' && (
        <div className="space-y-4">
          <Appearance />
          <OnboardingSettingsCard />
        </div>
      )}
      {tab === 'account' && (
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <Account />
          <Card title={t('Điều khoản sử dụng và miễn trừ trách nhiệm')}>
            <LegalSummary />
          </Card>
        </div>
      )}
    </div>
  );
}

// ---------- cơ sở: thông tin, phí giao hàng, giao hàng và điều phối, chuyển khoản, in; một nút Lưu cho cả tab
function Shop() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['shop'], queryFn: () => api.get<ShopDto>('/shop') });
  const [f, setF] = useState<ShopDto | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (q.data) setF(q.data);
  }, [q.data]);
  if (!f) return <Loading />;
  const dirty = JSON.stringify(f) !== JSON.stringify(q.data);
  const save = async () => {
    setBusy(true);
    try {
      await api.put('/shop', f);
      await qc.invalidateQueries({ queryKey: ['shop'] });
      toast(t('Đã lưu'));
    } catch (e) {
      toast(errMsg(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  const num = (v: string) => Math.max(0, Math.round(Number(v) || 0));
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-slate-500">{t('Hiện trên giao diện, tem vận đơn và biên bản đối soát.')}</p>
        <Button data-tour="settings-save" onClick={save} loading={busy} disabled={!dirty}>
          {dirty ? t('Lưu thay đổi') : t('Đã lưu')}
        </Button>
      </div>
      <div className="grid items-start gap-4 xl:grid-cols-2">
        <div data-tour="settings-shop">
        <Card title={t('Thông tin cơ sở')}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t('Tên cơ sở')} className="sm:col-span-2">
              <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
            </Field>
            <Field label={t('Địa chỉ')}>
              <Input value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} />
            </Field>
            <Field label={t('Số điện thoại')}>
              <Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
            </Field>
            <Field label={t('Múi giờ')} hint={t('Dùng để tính ngày của đơn. Để trống: theo giờ của máy chạy phần mềm.')} className="sm:col-span-2">
              <Input value={f.timezone} placeholder="Asia/Ho_Chi_Minh" onChange={(e) => setF({ ...f, timezone: e.target.value })} />
            </Field>
          </div>
        </Card>
        </div>
        <div data-tour="settings-fees">
          <Card title={t('Phí giao hàng')}>
            <p className="mb-3 text-sm text-slate-500">{t('Phí giao = phí cơ bản của tuyến tới mức trọng lượng cơ bản + mỗi kg vượt × phí mỗi kg của tuyến; cộng phí thu hộ và phụ phí giao nhanh. Phí từng tuyến khai ở màn Tuyến giao.')}</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t('Trọng lượng cơ bản (kg)')} hint={t('Đã tính trong phí cơ bản của tuyến.')}>
                <Input type="number" min={0} max={100} step={0.5} value={f.baseWeightG / 1000} onChange={(e) => setF({ ...f, baseWeightG: Math.min(100_000, Math.max(0, Math.round((Number(e.target.value) || 0) * 1000))) })} />
              </Field>
              <Field label={t('Hệ số quy đổi thể tích')} hint={t('kg quy đổi = dài × rộng × cao (cm) / hệ số; lấy số lớn hơn giữa cân thật và quy đổi. Để 0 nếu không quy đổi.')}>
                <Input type="number" min={0} max={20000} step={1000} value={f.volumetricDivisor} onChange={(e) => setF({ ...f, volumetricDivisor: Math.min(20000, num(e.target.value)) })} />
              </Field>
              <Field label={t('Phí thu hộ (phần nghìn tiền thu hộ)')} hint={t('Ví dụ 5 = 0,5% tiền thu hộ.')}>
                <Input type="number" min={0} max={100} value={f.codFeePermille} onChange={(e) => setF({ ...f, codFeePermille: Math.min(100, num(e.target.value)) })} />
              </Field>
              <Field label={t('Phí thu hộ tối thiểu (đồng)')}>
                <Input type="number" min={0} step={1000} value={f.codFeeMin} onChange={(e) => setF({ ...f, codFeeMin: Math.min(1_000_000, num(e.target.value)) })} />
              </Field>
              <Field label={t('Phụ phí giao nhanh (đồng)')}>
                <Input type="number" min={0} step={1000} value={f.expressFee} onChange={(e) => setF({ ...f, expressFee: Math.min(10_000_000, num(e.target.value)) })} />
              </Field>
              <Field label={t('Phí hoàn hàng (% phí giao)')} hint={t('Tính khi đơn hoàn về người gửi.')}>
                <Input type="number" min={0} max={200} value={f.returnFeePercent} onChange={(e) => setF({ ...f, returnFeePercent: Math.min(200, num(e.target.value)) })} />
              </Field>
              <Field label={t('Bồi thường tối đa khi không khai giá trị hàng (đồng)')} hint={t('Có khai giá trị thì bồi thường tối đa bằng giá trị khai.')} className="sm:col-span-2">
                <Input type="number" min={0} step={100000} value={f.maxCompensation} onChange={(e) => setF({ ...f, maxCompensation: Math.min(1_000_000_000, num(e.target.value)) })} />
              </Field>
            </div>
          </Card>
        </div>
        <div data-tour="settings-delivery">
          <Card title={t('Giao hàng, điều phối')}>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t('Số lần giao tối đa')} hint={t('Giao thất bại đủ số lần này thì đơn chuyển chờ hoàn hàng.')}>
                <Input type="number" min={1} max={10} value={f.maxAttempts} onChange={(e) => setF({ ...f, maxAttempts: Math.max(1, Math.min(10, num(e.target.value))) })} />
              </Field>
              <label className="flex items-center gap-2 self-end pb-2 text-sm">
                <input type="checkbox" checked={f.requireProofPhoto} onChange={(e) => setF({ ...f, requireProofPhoto: e.target.checked })} /> {t('Bắt buộc chụp ảnh khi giao thành công')}
              </label>
              <Field label={t('Thời gian quay xe tối thiểu (phút)')} hint={t('Hai chuyến của cùng tài xế hoặc cùng xe phải cách nhau ít nhất chừng này; dùng để chặn trùng lịch.')}>
                <Input type="number" min={0} max={240} value={f.travelBufferMin} onChange={(e) => setF({ ...f, travelBufferMin: Math.min(240, num(e.target.value)) })} />
              </Field>
              <Field label={t('Độ dài một chuyến mặc định (phút)')} hint={t('Gợi ý giờ về khi xếp chuyến.')}>
                <Input type="number" min={30} max={840} step={15} value={f.tripMinutes} onChange={(e) => setF({ ...f, tripMinutes: Math.max(30, Math.min(840, num(e.target.value))) })} />
              </Field>
              <Field label={t('Giờ chạy chuẩn của xe mỗi ngày')} hint={t('Mẫu số khi tính công suất xe trong báo cáo.')}>
                <Input type="number" min={1} max={24} value={f.vehicleHoursPerDay} onChange={(e) => setF({ ...f, vehicleHoursPerDay: Math.max(1, Math.min(24, num(e.target.value))) })} />
              </Field>
              <Field label={t('Điều khoản in trên tem vận đơn, biên bản đối soát')} hint={t('Ví dụ: hàng cấm gửi, mức bồi thường, thời hạn khiếu nại.')} className="sm:col-span-2">
                <Textarea rows={3} value={f.intakeTerms} onChange={(e) => setF({ ...f, intakeTerms: e.target.value })} />
              </Field>
            </div>
          </Card>
        </div>
        <Card title={t('Tài khoản nhận chuyển khoản')}>
          <p className="mb-3 text-sm text-slate-500">{t('Khi người gửi hoặc người nhận chuyển khoản, phiếu in hiện mã VietQR đúng số tiền. Mã tạo ngay trên máy, không cần mạng.')}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t('Ngân hàng')}>
              <Select value={f.bankBin} onChange={(e) => setF({ ...f, bankBin: e.target.value })}>
                <option value="">{t('Chưa chọn')}</option>
                {VN_BANKS.map((b) => (
                  <option key={b.bin} value={b.bin}>
                    {b.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t('Số tài khoản')}>
              <Input value={f.bankAccountNo} onChange={(e) => setF({ ...f, bankAccountNo: e.target.value.trim() })} />
            </Field>
            <Field label={t('Tên chủ tài khoản')} className="sm:col-span-2">
              <Input value={f.bankAccountName} onChange={(e) => setF({ ...f, bankAccountName: e.target.value.toUpperCase() })} />
            </Field>
          </div>
        </Card>
        <Card title={t('In tem, phiếu')}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t('Khổ giấy máy in nhiệt')}>
              <Select value={f.paperWidth} onChange={(e) => setF({ ...f, paperWidth: e.target.value as '80' | '58' })}>
                <option value="80">80 mm (K80)</option>
                <option value="58">58 mm (K58)</option>
              </Select>
            </Field>
            <label className="flex items-center gap-2 self-end pb-2 text-sm">
              <input type="checkbox" checked={f.autoPrint} onChange={(e) => setF({ ...f, autoPrint: e.target.checked })} /> {t('Tự in tem vận đơn sau khi nhận đơn')}
            </label>
            <Field label={t('Lời chào cuối trang in')} className="sm:col-span-2">
              <Input value={f.receiptFooter} onChange={(e) => setF({ ...f, receiptFooter: e.target.value })} />
            </Field>
          </div>
        </Card>
      </div>
    </div>
  );
}

// ---------- tài khoản
function Account() {
  const me = useApp((s) => s.me)!;
  const [f, setF] = useState({ current: '', next: '', next2: '' });
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (f.next !== f.next2) return toast(t('Hai mật khẩu không khớp'), 'error');
    setBusy(true);
    try {
      await api.post('/auth/password', { current: f.current, next: f.next });
      setF({ current: '', next: '', next2: '' });
      toast(t('Đã đổi mật khẩu'));
    } catch (e) {
      toast(errMsg(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card title={t('Đổi mật khẩu · {name}', { name: `${me.fullName} (@${me.username})` })}>
      <div className="space-y-3">
        <Field label={t('Mật khẩu hiện tại')}>
          <Input type="password" value={f.current} onChange={(e) => setF({ ...f, current: e.target.value })} autoComplete="current-password" />
        </Field>
        <Field label={t('Mật khẩu mới')}>
          <Input type="password" value={f.next} onChange={(e) => setF({ ...f, next: e.target.value })} autoComplete="new-password" />
        </Field>
        <Field label={t('Nhập lại mật khẩu mới')}>
          <Input type="password" value={f.next2} onChange={(e) => setF({ ...f, next2: e.target.value })} autoComplete="new-password" />
        </Field>
        <Button onClick={save} loading={busy} disabled={!f.current || f.next.length < 8}>
          {t('Đổi mật khẩu')}
        </Button>
      </div>
    </Card>
  );
}

// ---------- sao lưu: Excel đơn hàng hằng ngày (bản sao lưu dữ liệu chạy tự động mỗi ngày, xem docs/04-cai-dat-vps.md)
type ExcelList = { enabled: boolean; keep: number; items: { name: string; size: number; createdAt: number }[] };
const size = (b: number) => (b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.ceil(b / 1024)} KB`);

function OrdersExcelCard() {
  const qc = useQueryClient();
  const xl = useQuery({ queryKey: ['orders-excel'], queryFn: () => api.get<ExcelList>('/backup/orders-excel') });
  const save = async (on: boolean) => {
    try {
      await api.put('/backup/orders-excel', { enabled: on });
      toast(on ? t('Đã bật xuất Excel đơn hàng hằng ngày') : t('Đã tắt xuất Excel đơn hàng hằng ngày'));
      void qc.invalidateQueries({ queryKey: ['orders-excel'] });
    } catch (e) {
      toast(errMsg(e), 'error');
    }
  };
  return (
    <Card title={t('Excel đơn hàng hằng ngày')}>
      <div className="space-y-3 text-sm" data-tour="orders-excel">
        <label className="flex items-center gap-2">
          <Switch checked={xl.data?.enabled ?? true} onChange={(v) => void save(v)} label={t('Xuất Excel danh sách đơn hàng mỗi ngày')} />
          <span className="font-medium">{t('Xuất Excel danh sách đơn hàng mỗi ngày')}</span>
        </label>
        <p className="text-slate-500">
          {t('Sau mỗi ngày, tự lưu file Excel các vận đơn nhận trong ngày (trạng thái, thu hộ, phí) và các lần giao trong ngày, cạnh bản sao lưu. Giữ {n} bản gần nhất. Mở được bằng Excel hoặc Google Sheets mà không cần phần mềm.', { n: xl.data?.keep ?? 5 })}
        </p>
        {!xl.data ? (
          <Loading />
        ) : xl.data.items.length > 0 ? (
          <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
            {xl.data.items.map((f) => (
              <li key={f.name} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                <span className="flex items-center gap-2 font-mono text-xs">
                  <FileSpreadsheet size={14} className="text-emerald-600" /> {f.name}
                </span>
                <span className="flex items-center gap-3">
                  <span className="text-xs text-slate-500">{size(f.size)}</span>
                  <Button size="sm" variant="outline" onClick={() => void download(`/backup/orders-excel/${encodeURIComponent(f.name)}/download`, f.name).catch((e) => toast(errMsg(e), 'error'))}>
                    <Download size={14} /> {t('Tải về')}
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <div className="text-slate-500">{t('Chưa có file nào. File của một ngày được tạo sau khi ngày đó kết thúc (ngày không có đơn thì không tạo file).')}</div>
        )}
      </div>
    </Card>
  );
}
