// SPDX-License-Identifier: GPL-3.0-or-later
// Dữ kiện cho checklist người mới, đọc từ API có sẵn của HOLO Delivery (chỉ GET, không sửa server).
// Mỗi dữ kiện đọc riêng: lỗi/thiếu quyền => undefined (coi như chưa biết, việc đó chưa đánh dấu).
import { apiGet } from './adapter.ts';
import type { Facts, Viewer } from './types.ts';

async function safe<T>(fn: () => Promise<T>): Promise<T | undefined> {
  try {
    return await fn();
  } catch {
    return undefined;
  }
}

export async function loadFacts(v: Viewer): Promise<Facts> {
  const has = (p: string) => v.permissions.includes(p);
  const [shop, routes, orders, delivered] = await Promise.all([
    safe(() => apiGet<{ phone?: string | null; address?: string | null }>('/shop')),
    safe(() => apiGet<unknown[]>('/routes')),
    has('order.view') ? safe(() => apiGet<{ tripId: string | null; status: string }[]>('/orders?filter=all')) : undefined,
    has('order.view') ? safe(() => apiGet<unknown[]>('/orders?filter=delivered')) : undefined,
  ]);
  return {
    shopInfo: shop ? !!(shop.phone?.trim() || shop.address?.trim()) : undefined,
    hasRoute: Array.isArray(routes) ? routes.length > 0 : undefined,
    hasOrder: Array.isArray(orders) ? orders.length > 0 : undefined,
    // Đơn đã lên chuyến (đang giao hoặc đã có kết quả) nghĩa là đã xếp chuyến cho tài xế
    hasTrip: Array.isArray(orders) ? orders.some((o) => !!o.tripId || ['out', 'failed', 'delivered', 'returning', 'returned'].includes(o.status)) : undefined,
    hasDelivered: Array.isArray(delivered) ? delivered.length > 0 : undefined,
  };
}
