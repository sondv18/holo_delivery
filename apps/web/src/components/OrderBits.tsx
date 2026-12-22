// SPDX-License-Identifier: GPL-3.0-or-later
// Mảnh giao diện dùng chung cho vận đơn: nhãn trạng thái, trọng lượng, nhãn chuyến.
import { ORDER_STATUS_COLORS, ORDER_STATUS_LABELS, TRIP_STATUS_LABELS, type OrderStatus, type TripStatus } from '@delivery/shared';
import { t } from '../lib/i18n.ts';
import { fmtNum } from '../lib/format.ts';
import { Badge } from './ui.tsx';

export function StatusBadge({ status, late }: { status: OrderStatus; late?: boolean }) {
  return (
    <span className="inline-flex flex-wrap gap-1">
      <Badge color={ORDER_STATUS_COLORS[status]}>{t(ORDER_STATUS_LABELS[status])}</Badge>
      {late && <Badge color="red">{t('Trễ hạn')}</Badge>}
    </span>
  );
}

const TRIP_COLORS: Record<TripStatus, string> = { planned: 'blue', in_progress: 'amber', done: 'green', cancelled: 'slate' };
export function TripBadge({ status, late }: { status: TripStatus; late?: boolean }) {
  return <Badge color={late ? 'red' : TRIP_COLORS[status]}>{late ? t('Trễ giờ') : t(TRIP_STATUS_LABELS[status])}</Badge>;
}

/** Gam → kg, một chữ số thập phân. */
export const kg = (g: number) => t('{n} kg', { n: fmtNum(Math.round(g / 100) / 10) });

/** Giờ ngắn HH:MM theo giờ máy. */
export const hhmm = (ms: number) => {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
