// SPDX-License-Identifier: GPL-3.0-or-later
// Cập nhật tức thời: máy chủ báo "dữ liệu nào vừa đổi" qua SSE, màn hình tự tải lại phần đó.
// Mất kết nối thì EventSource tự nối lại; các truy vấn quan trọng vẫn tự tải lại mỗi 30 giây.
import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';

const KEYS: Record<string, string[][]> = {
  orders: [['orders'], ['order'], ['order-counts'], ['trips'], ['trip'], ['cod'], ['payouts'], ['claims'], ['payroll'], ['report'], ['cash'], ['customers'], ['customer']],
  trips: [['trips'], ['trip'], ['order'], ['orders'], ['order-counts'], ['payroll'], ['cod'], ['suggest'], ['suggest-vehicles']],
  catalog: [['routes'], ['staff'], ['shop'], ['vehicles']],
};

export function useLive(): boolean {
  const qc = useQueryClient();
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const es = new EventSource('/api/v1/events');
    es.addEventListener('hello', () => {
      setOnline(true);
      // vừa nối lại: tải lại hết phòng khi lỡ sự kiện lúc mất mạng
      for (const ks of Object.values(KEYS)) for (const k of ks) void qc.invalidateQueries({ queryKey: k });
    });
    es.addEventListener('change', (e) => {
      try {
        const { kind } = JSON.parse((e as MessageEvent).data) as { kind: string };
        for (const k of KEYS[kind] ?? []) void qc.invalidateQueries({ queryKey: k });
      } catch {
        /* bỏ qua */
      }
    });
    es.onerror = () => setOnline(false);
    return () => es.close();
  }, [qc]);
  return online;
}

/** Mã ngẫu nhiên chống gửi trùng (BR-03). */
export const newKey = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);
