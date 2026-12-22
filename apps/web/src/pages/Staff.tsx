// SPDX-License-Identifier: GPL-3.0-or-later
// Nhân viên: một danh sách chung cho hồ sơ nhân viên (tài xế, nhân viên kho, điều phối…) và tài khoản đăng nhập.
// Một người có thể có hồ sơ, có tài khoản, hoặc cả hai (xem chuyến và tiền công của mình).
// Tài xế khai tuyến quen để màn điều phối gợi ý đúng người; tiền công gồm tiền mỗi đơn giao thành công và giờ công.
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { ROLE_LABELS, type RouteDto, type StaffDto, type StaffSalaryDto, type UserDto } from '@delivery/shared';
import { api, errMsg } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { fmtAgo, fmtVnd, todayIso } from '../lib/format.ts';
import { toast, useApp } from '../lib/store.ts';
import { Badge, Button, Card, Field, Input, Loading, Modal, PageHeader, Select, cx } from '../components/ui.tsx';

type Person = { staff: StaffDto | null; user: UserDto | null };
type Role = 'manager' | 'dispatcher' | 'driver' | 'hub';

export default function Staff() {
  const staff = useQuery({ queryKey: ['staff'], queryFn: () => api.get<StaffDto[]>('/staff') });
  const users = useQuery({ queryKey: ['users'], queryFn: () => api.get<UserDto[]>('/users') });
  const routes = useQuery({ queryKey: ['routes'], queryFn: () => api.get<RouteDto[]>('/routes') });
  const canPay = useApp((x) => x.can)('payroll.manage');
  const salaries = useQuery({ queryKey: ['staff-salary', 'all'], queryFn: () => api.get<Record<string, number>>('/staff-salaries'), enabled: canPay });
  const [edit, setEdit] = useState<Person | 'new' | null>(null);
  const routeName = new Map((routes.data ?? []).map((x) => [x.id, x.code || x.name]));

  const people: Person[] = [];
  if (staff.data && users.data) {
    const byId = new Map(users.data.map((u) => [u.id, u]));
    const linked = new Set(staff.data.map((s) => s.userId).filter(Boolean));
    people.push(
      ...staff.data.map((s) => ({ staff: s, user: s.userId ? (byId.get(s.userId) ?? null) : null })),
      ...users.data.filter((u) => !linked.has(u.id)).map((u) => ({ staff: null, user: u })),
    );
  }
  // Người đang làm lên trước
  const working = (p: Person) => (p.staff ? p.staff.active : !!p.user?.active);
  people.sort((a, b) => Number(working(b)) - Number(working(a)));

  return (
    <div>
      <PageHeader
        title={t('Nhân viên')}
        actions={
          <Button data-tour="staff-add" onClick={() => setEdit('new')}>
            <Plus size={16} /> {t('Thêm nhân viên')}
          </Button>
        }
      />
      <div data-tour="staff-list">
        <Card>
          <p className="mb-3 text-sm text-slate-500">
            {t(
              'Tài xế được xếp làm tài xế của chuyến giao; khai tuyến quen để màn điều phối gợi ý đúng người. Tiền công tài xế = tiền mỗi đơn giao thành công + giờ công của chuyến. Quản lý, điều phối, nhân viên kho cũng khai ở đây để lưu số điện thoại, lương cứng. Tài khoản đăng nhập không bắt buộc. Người nghỉ việc thì bỏ chọn Đang làm, lịch sử vẫn giữ.',
            )}
          </p>
          {!staff.data || !users.data ? (
            <Loading />
          ) : (
            <div className="divide-y divide-slate-100">
              <div className="hidden items-center gap-3 pb-1.5 text-xs font-medium text-slate-400 sm:flex">
                <span className="flex-1">{t('Tên')}</span>
                <span className="w-32">{t('Số điện thoại')}</span>
                <span className="w-40 text-right">{t('Mỗi đơn · giờ công')}</span>
                {canPay && <span className="w-32 text-right">{t('Lương cứng/tháng')}</span>}
                <span className="w-44" />
                <span className="w-28" />
              </div>
              {people.map((p) => {
                const name = p.staff?.name ?? p.user!.fullName;
                return (
                  <button key={p.staff?.id ?? p.user!.id} className="flex w-full flex-wrap items-center gap-3 py-2 text-left hover:bg-slate-50" onClick={() => setEdit(p)}>
                    <div className="min-w-0 flex-1">
                      <div className="font-medium">
                        {name} {!working(p) && <Badge>{t('Nghỉ việc')}</Badge>}
                      </div>
                      <div className="text-xs text-slate-500">{p.user ? `@${p.user.username}` : t('Không có tài khoản đăng nhập')}</div>
                      {p.staff?.isDriver && p.staff.routeIds.length > 0 && (
                        <div className="mt-0.5 text-xs text-slate-500">
                          {t('Tuyến quen')}: {p.staff.routeIds.map((x) => routeName.get(x)).filter(Boolean).join(' · ')}
                        </div>
                      )}
                    </div>
                    <span className="w-32 text-sm text-slate-600 tabular">{p.staff?.phone || <span className="text-slate-300">—</span>}</span>
                    <span className="w-40 text-right text-xs text-slate-600 tabular">
                      {p.staff && (p.staff.perDrop || p.staff.hourlyRate) ? (
                        <>
                          {p.staff.perDrop ? fmtVnd(p.staff.perDrop) : '—'} · {p.staff.hourlyRate ? t('{n}/giờ', { n: fmtVnd(p.staff.hourlyRate) }) : '—'}
                        </>
                      ) : (
                        <span className="text-slate-300">—</span>
                      )}
                    </span>
                    {canPay && (
                      <span className="w-32 text-right text-sm tabular" title={t('Lương cứng mỗi tháng')}>
                        {p.staff && salaries.data?.[p.staff.id] ? <b className="font-semibold">{fmtVnd(salaries.data[p.staff.id]!)}</b> : <span className="text-slate-300">—</span>}
                      </span>
                    )}
                    <span className="flex w-44 flex-wrap justify-end gap-1">
                      {p.staff?.isDriver && <Badge color="slate">{t('Tài xế')}</Badge>}
                      {p.user && p.user.role !== 'driver' && <Badge color="brand">{t(ROLE_LABELS[p.user.role])}</Badge>}
                      {p.user && p.user.role !== 'owner' && !p.user.active && working(p) && <Badge>{t('Đã khóa đăng nhập')}</Badge>}
                    </span>
                    <span className="w-28 text-right text-xs text-slate-500">{p.user ? (p.user.lastLoginAt ? fmtAgo(p.user.lastLoginAt) : t('chưa đăng nhập')) : ''}</span>
                  </button>
                );
              })}
              {people.length === 0 && <p className="py-2 text-sm text-slate-500">{t('Chưa có nhân viên nào.')}</p>}
            </div>
          )}
        </Card>
      </div>
      {edit && <PersonDialog p={edit === 'new' ? { staff: null, user: null } : edit} routes={routes.data ?? []} onClose={() => setEdit(null)} />}
    </div>
  );
}

function PersonDialog({ p, routes, onClose }: { p: Person; routes: RouteDto[]; onClose: () => void }) {
  const qc = useQueryClient();
  const { staff: s, user: u } = p;
  const owner = u?.role === 'owner';
  const [name, setName] = useState(s?.name ?? u?.fullName ?? '');
  const [phone, setPhone] = useState(s?.phone ?? '');
  const [isDriver, setIsDriver] = useState(s ? s.isDriver : !u);
  const [working, setWorking] = useState(s?.active ?? true);
  const [hasLogin, setHasLogin] = useState(!!u);
  const [username, setUsername] = useState(u?.username ?? '');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<Role>(u && u.role !== 'owner' ? u.role : 'driver');
  const [canLogin, setCanLogin] = useState(u?.active ?? true);
  const [routeIds, setRouteIds] = useState<string[]>(s?.routeIds ?? []);
  const [hourlyRate, setHourlyRate] = useState(s?.hourlyRate ?? 0);
  const [perDrop, setPerDrop] = useState(s?.perDrop ?? 0);
  const [busy, setBusy] = useState(false);
  // Lương cứng mỗi tháng: chỉ người quản lý tiền công xem và sửa; đổi mức thì chọn ngày áp dụng
  const canPay = useApp((x) => x.can)('payroll.manage') && !owner;
  const salary = useQuery({ queryKey: ['staff-salary', s?.id], queryFn: () => api.get<StaffSalaryDto>(`/staff/${s!.id}/salary`), enabled: !!s && canPay });
  const [pay, setPay] = useState<number | null>(s ? null : 0);
  const [payFrom, setPayFrom] = useState(todayIso());
  useEffect(() => {
    if (salary.data) setPay(salary.data.amount);
  }, [salary.data]);
  const payChanged = pay !== null && pay !== (salary.data?.amount ?? 0);

  const save = async () => {
    setBusy(true);
    try {
      // Tài khoản trước (dễ lỗi nhất: trùng tên đăng nhập, mật khẩu ngắn), rồi mới tới hồ sơ nhân viên gắn với tài khoản đó
      let userId = u?.id ?? null;
      if (hasLogin) {
        const body = { username, fullName: name, role, password: password || undefined, active: working ? canLogin : false };
        const r = u ? await api.put<UserDto>(`/users/${u.id}`, body) : await api.post<UserDto>('/users', body);
        userId = r.id;
      }
      // Mọi nhân viên đều có hồ sơ (SĐT, lương cứng, tiền công); chỉ tài xế mới được xếp làm tài xế của chuyến
      if (!owner || isDriver || s) {
        const body = { name, phone, userId, sort: s?.sort ?? 0, active: working, isDriver, routeIds: isDriver ? routeIds : [], hourlyRate, perDrop };
        const r = s ? await api.put<StaffDto>(`/staff/${s.id}`, body) : await api.post<StaffDto>('/staff', body);
        if (canPay && working && payChanged) await api.put(`/staff/${r.id}/salary`, { amount: pay, from: payFrom });
      }
      for (const k of ['staff', 'users', 'staff-salary', 'payroll', 'trips']) void qc.invalidateQueries({ queryKey: [k] });
      toast(t('Đã lưu'));
      onClose();
    } catch (e) {
      toast(errMsg(e), 'error');
      // Có thể tài khoản đã tạo xong mà hồ sơ lỗi: tải lại để danh sách đúng
      void qc.invalidateQueries({ queryKey: ['users'] });
    } finally {
      setBusy(false);
    }
  };

  const shownRoutes = routes.filter((r) => r.active || routeIds.includes(r.id));
  return (
    <Modal
      open
      onClose={onClose}
      title={s || u ? t('Sửa nhân viên') : t('Thêm nhân viên')}
      wide
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('Hủy')}
          </Button>
          <Button onClick={save} loading={busy} disabled={!name.trim()}>
            {t('Lưu')}
          </Button>
        </>
      }
    >
      <div className="grid gap-6 md:grid-cols-2">
        <div className="space-y-3">
          <Field label={t('Tên')} hint={isDriver ? t('Tên ngắn, dễ đọc trên lịch chuyến') : undefined}>
            <Input value={name} onChange={(e) => setName(e.target.value)} autoFocus />
          </Field>
          {(!owner || isDriver || s) && (
            <Field label={t('Số điện thoại')}>
              <Input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
            </Field>
          )}
          <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={isDriver} onChange={(e) => setIsDriver(e.target.checked)} /> {t('Tài xế giao hàng (được xếp làm tài xế của chuyến)')}
            </label>
            {!owner && (
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={working} onChange={(e) => setWorking(e.target.checked)} /> {t('Đang làm')}
              </label>
            )}
          </div>

          {isDriver && (
            <Field label={t('Tuyến quen')} hint={t('Màn điều phối gợi ý tài xế quen tuyến trước.')}>
              {shownRoutes.length ? (
                <div className="flex flex-wrap gap-1">
                  {shownRoutes.map((r) => {
                    const on = routeIds.includes(r.id);
                    return (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => setRouteIds(on ? routeIds.filter((v) => v !== r.id) : [...routeIds, r.id])}
                        className={cx('rounded-full border px-2.5 py-0.5 text-xs font-medium', on ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-300 bg-white text-slate-600 hover:border-brand-400')}
                      >
                        {r.code ? `${r.code} · ${r.name}` : r.name}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs text-slate-500">{t('Chưa có tuyến. Thêm ở màn Tuyến giao.')}</p>
              )}
            </Field>
          )}

          {canPay && (
            <div className="grid gap-3 rounded-lg border border-slate-200 p-3 sm:grid-cols-2">
              <Field label={t('Tiền mỗi đơn giao thành công (đồng)')}>
                <Input type="number" min={0} step={1000} value={perDrop || ''} placeholder="0" onChange={(e) => setPerDrop(Math.max(0, Number(e.target.value) || 0))} />
              </Field>
              <Field label={t('Đơn giá giờ công (đồng/giờ)')}>
                <Input type="number" min={0} step={5000} value={hourlyRate || ''} placeholder="0" onChange={(e) => setHourlyRate(Math.max(0, Number(e.target.value) || 0))} />
              </Field>
              <p className="text-xs text-slate-500 sm:col-span-2">
                {t('Tiền mỗi đơn chốt lúc giao thành công. Giờ công = số phút từ lúc xuất phát đến khi chuyến về × đơn giá. Để 0 nếu không tính.')}
              </p>
            </div>
          )}

          {canPay && working && pay !== null && (
            <div className="rounded-lg border border-slate-200 p-3">
              <div className="flex flex-wrap items-end gap-3">
                <Field label={t('Lương cứng mỗi tháng (đồng)')} className="min-w-40 flex-1">
                  <Input type="number" min={0} step={100000} value={pay || ''} placeholder={t('Không có')} onChange={(e) => setPay(Math.max(0, Number(e.target.value) || 0))} />
                </Field>
                {payChanged && (
                  <Field label={t('Áp dụng từ ngày')}>
                    <Input type="date" value={payFrom} onChange={(e) => setPayFrom(e.target.value)} className="w-40!" />
                  </Field>
                )}
              </div>
              <p className="mt-1.5 text-xs text-slate-500">
                {t('Bảng tiền công chia theo ngày: trọn tháng nhận đủ, kỳ ngắn hơn nhận theo số ngày. Đổi mức chỉ tính từ ngày áp dụng, kỳ trước giữ nguyên.')}
              </p>
              {salary.data && salary.data.history.length > 0 && (
                <details className="mt-1.5 text-xs text-slate-500">
                  <summary className="cursor-pointer">{t('Lịch sử lương cứng')}</summary>
                  <ul className="mt-1 space-y-0.5">
                    {salary.data.history.map((h) => (
                      <li key={h.from}>
                        {t('Từ {day}: {amount}', { day: h.from, amount: h.amount ? fmtVnd(h.amount) : t('không có') })}
                        {h.by && <span className="text-slate-400"> · {h.by}</span>}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </div>
          )}
        </div>

        <div className="space-y-3 md:border-l md:border-slate-100 md:pl-6">
          <label className="flex items-center gap-2 text-sm font-medium">
            <input type="checkbox" checked={hasLogin} disabled={!!u} onChange={(e) => setHasLogin(e.target.checked)} /> {t('Có tài khoản đăng nhập')}
          </label>
          {hasLogin ? (
            <div className="space-y-3">
              <Field label={t('Tên đăng nhập')}>
                <Input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="off" />
              </Field>
              <Field label={u ? t('Mật khẩu mới (để trống nếu không đổi)') : t('Mật khẩu (tối thiểu 8 ký tự)')}>
                <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
              </Field>
              {!owner && (
                <>
                  <Field label={t('Vai trò')}>
                    <Select value={role} onChange={(e) => setRole(e.target.value as Role)}>
                      <option value="manager">{t('Quản lý (phí, bồi thường, hủy đơn, đối soát, thu chi, báo cáo)')}</option>
                      <option value="dispatcher">{t('Tiếp nhận, điều phối (nhận đơn, xếp chuyến, đối soát tài xế)')}</option>
                      <option value="driver">{t('Tài xế giao hàng (chuyến của mình: lên xe, giao, báo thất bại)')}</option>
                      <option value="hub">{t('Nhân viên kho (nhận hàng vào kho, phân tuyến, trả hàng hoàn)')}</option>
                    </Select>
                  </Field>
                  {working && (
                    <label className="flex items-center gap-2 text-sm">
                      <input type="checkbox" checked={canLogin} onChange={(e) => setCanLogin(e.target.checked)} /> {t('Cho phép đăng nhập')}
                    </label>
                  )}
                </>
              )}
            </div>
          ) : (
            <p className="text-xs text-slate-500">{t('Tài xế có tài khoản thì xem và làm chuyến của mình trên điện thoại.')}</p>
          )}
        </div>
      </div>
    </Modal>
  );
}
