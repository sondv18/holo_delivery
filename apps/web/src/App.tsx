// SPDX-License-Identifier: GPL-3.0-or-later
import { lazy, Suspense, useEffect, useState } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router';
import type { MeDto } from '@delivery/shared';
import { api, ApiError, setCsrf, setUnauthorizedHandler } from './lib/api.ts';
import { useApp } from './lib/store.ts';
import { t } from './lib/i18n.ts';
import { Layout } from './components/Layout.tsx';
import { Loading } from './components/ui.tsx';
import { Toasts } from './components/Toasts.tsx';
import { LoginPage } from './pages/Login.tsx';
import { useLive } from './lib/live.ts';
import { SetupPage } from './pages/Setup.tsx';
import { OnboardingProvider } from './onboarding/index.ts';

const Dashboard = lazy(() => import('./pages/Dashboard.tsx'));
const Orders = lazy(() => import('./pages/Orders.tsx'));
const OrderNew = lazy(() => import('./pages/OrderNew.tsx'));
const OrderDetail = lazy(() => import('./pages/OrderDetail.tsx'));
const Hub = lazy(() => import('./pages/Hub.tsx'));
const Trips = lazy(() => import('./pages/Trips.tsx'));
const TripDetail = lazy(() => import('./pages/TripDetail.tsx'));
const RoutesPage = lazy(() => import('./pages/Routes.tsx'));
const Vehicles = lazy(() => import('./pages/Vehicles.tsx'));
const Cod = lazy(() => import('./pages/Cod.tsx'));
const Payouts = lazy(() => import('./pages/Payouts.tsx'));
const Claims = lazy(() => import('./pages/Claims.tsx'));
const Customers = lazy(() => import('./pages/Customers.tsx'));
const Staff = lazy(() => import('./pages/Staff.tsx'));
const Cash = lazy(() => import('./pages/Cash.tsx'));
const Payroll = lazy(() => import('./pages/Payroll.tsx'));
const PrintOrder = lazy(() => import('./print/PrintOrder.tsx'));
const PrintPayout = lazy(() => import('./print/PrintOrder.tsx').then((m) => ({ default: m.PrintPayout })));
const Settings = lazy(() => import('./pages/Settings.tsx'));
const Guide = lazy(() => import('./onboarding/components.tsx'));

type Boot = 'loading' | 'setup' | 'login' | 'ready' | 'offline';

export function App() {
  const [boot, setBoot] = useState<Boot>('loading');
  const [needsToken, setNeedsToken] = useState(false);
  const setMe = useApp((s) => s.setMe);
  const setMode = useApp((s) => s.setMode);
  const setVersion = useApp((s) => s.setVersion);
  const me = useApp((s) => s.me);
  const can = useApp((s) => s.can);
  const loc = useLocation();

  const load = async () => {
    try {
      const st = await api.get<{ setup: boolean; mode: 'desktop' | 'server'; needsToken: boolean; version: string }>('/setup/status');
      setMode(st.mode);
      setVersion(st.version);
      setNeedsToken(st.needsToken);
      if (!st.setup) return setBoot('setup');
      try {
        const m = await api.get<MeDto>('/auth/me');
        setCsrf(m.csrfToken);
        setMe(m);
        setBoot('ready');
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) setBoot('login');
        else throw e;
      }
    } catch {
      setBoot('offline');
    }
  };

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setMe(null);
      setBoot('login');
    });
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (boot === 'loading') return <Loading />;
  if (boot === 'offline')
    return (
      <div className="flex h-full items-center justify-center p-8 text-center">
        <div>
          <div className="text-lg font-semibold">{t('Không kết nối được máy chủ HOLO Delivery')}</div>
          <button className="mt-4 rounded bg-brand-600 px-4 py-2 text-white" onClick={() => void load()}>
            {t('Thử lại')}
          </button>
        </div>
      </div>
    );
  if (boot === 'setup')
    return (
      <>
        <SetupPage needsToken={needsToken} onDone={() => setBoot('login')} />
        <Toasts />
      </>
    );
  if (boot === 'login' || !me)
    return (
      <>
        <LoginPage onLogin={() => void load()} />
        <Toasts />
      </>
    );

  // Trang in (tem kiện, phiếu gửi, bảng kê đối soát): không menu
  // Hướng dẫn / product tour (module độc lập, xem docs/onboarding.md); trang in không hiện gì của module
  if (loc.pathname.startsWith('/print/'))
    return (
      <OnboardingProvider>
        <Suspense fallback={null}>
          <Routes>
            <Route path="/print/order/:id" element={<PrintOrder />} />
            <Route path="/print/payout/:id" element={<PrintPayout />} />
          </Routes>
        </Suspense>
      </OnboardingProvider>
    );

  // Tài xế vào thẳng Chuyến của tôi, kho vào màn quét kiện; ai không xem đơn thì vào Tổng quan
  const home = !can('order.view') ? '/dashboard' : me.role === 'driver' ? '/trips' : me.role === 'hub' ? '/hub' : '/orders';
  return (
    <OnboardingProvider>
      <Live />
      <Layout>
        <Suspense fallback={<Loading />}>
          <Routes>
            <Route path="/" element={<Navigate to={home} replace />} />
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/orders" element={<Orders />} />
            <Route path="/orders/new" element={<OrderNew />} />
            <Route path="/orders/:id" element={<OrderDetail />} />
            <Route path="/hub" element={<Hub />} />
            <Route path="/trips" element={<Trips />} />
            <Route path="/trips/:id" element={<TripDetail />} />
            <Route path="/routes" element={<RoutesPage />} />
            <Route path="/vehicles" element={<Vehicles />} />
            <Route path="/cod" element={<Cod />} />
            <Route path="/payouts" element={<Payouts />} />
            <Route path="/claims" element={<Claims />} />
            <Route path="/customers" element={<Customers />} />
            <Route path="/staff" element={<Staff />} />
            <Route path="/cash" element={<Cash />} />
            <Route path="/payroll" element={<Payroll />} />
            <Route path="/reports" element={<Navigate to="/dashboard" replace />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="/guide" element={<Guide />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </Layout>
      <Toasts />
    </OnboardingProvider>
  );
}

/** Nhận thông báo dữ liệu đổi từ máy chủ để các màn hình đang mở tự cập nhật. */
function Live() {
  useLive();
  return null;
}
