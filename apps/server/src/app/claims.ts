// SPDX-License-Identifier: GPL-3.0-or-later
// KHIẾU NẠI, HỎNG, THẤT LẠC và bồi thường (docs/02-dac-ta.md BR-37).
import type { z } from 'zod';
import { CLAIM_KIND_LABELS, compensationCap, type ClaimDecideInput, type ClaimDto, type ClaimInput, type ClaimListQuery, type OrderDto } from '@delivery/shared';
import type { Actor, AppContext } from '../core/context.ts';
import type { Row } from '../db/database.ts';
import { badRequest, conflict, notFound } from '../core/errors.ts';
import { uuidv7 } from '../core/ids.ts';
import { requirePerm } from './perm.ts';
import { getShop, shopDay } from './shop.ts';
import { assertOpen } from './payroll.ts';
import { claimDtos, event, load, orderDto, parcelsOf, scan, setStatus } from './orders.ts';

type ClaimIn = z.infer<typeof ClaimInput>;

/** Ghi một khiếu nại chờ xử lý (dùng cả khi kết thúc chuyến thiếu kiện, khi người nhận từ chối vì hàng hỏng). Cùng khóa không ghi lần hai. */
export function insertClaim(ctx: AppContext, actor: Actor, orderId: string, i: ClaimIn): void {
  if (ctx.db.get('SELECT 1 FROM claims WHERE client_key = ?', i.clientKey)) return;
  if (i.parcelId && !ctx.db.get('SELECT 1 FROM parcels WHERE id = ? AND order_id = ?', i.parcelId, orderId)) throw notFound('Kiện của đơn');
  ctx.db.run(
    "INSERT INTO claims(id, order_id, parcel_id, kind, description, requested, state, client_key, created_by, created_at) VALUES (?,?,?,?,?,?,'open',?,?,?)",
    uuidv7(),
    orderId,
    i.parcelId,
    i.kind,
    i.description,
    i.requested,
    i.clientKey,
    actor.userId,
    ctx.now(),
  );
  event(ctx, actor, orderId, 'claim', null, null, `${CLAIM_KIND_LABELS[i.kind]}: ${i.description}${i.requested ? `, đề nghị ${i.requested.toLocaleString('vi-VN')} đ` : ''}`);
}

export function addClaim(ctx: AppContext, actor: Actor, orderId: string, i: ClaimIn): OrderDto {
  requirePerm(actor, 'order.create');
  ctx.db.tx(() => {
    const o = load(ctx, orderId);
    if (o.status === 'cancelled') throw conflict('ORDER_CLOSED', 'Đơn đã hủy');
    insertClaim(ctx, actor, orderId, i);
  });
  ctx.notify('orders');
  return orderDto(ctx, orderId);
}

export function listClaims(ctx: AppContext, actor: Actor, q: z.infer<typeof ClaimListQuery>): ClaimDto[] {
  requirePerm(actor, 'order.view');
  return q.state === 'all' ? claimDtos(ctx, '1 = 1') : claimDtos(ctx, 'k.state = ?', q.state);
}

/**
 * BR-37: chấp nhận thì bồi thường không vượt giá trị hàng khai (chưa khai thì không vượt mức tối đa trong Cài đặt),
 * có thể trừ vào tiền công người chịu trách nhiệm; thất lạc hết kiện của đơn chưa giao thì đơn chuyển Thất lạc.
 */
export function decideClaim(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof ClaimDecideInput>): ClaimDto {
  requirePerm(actor, 'order.price');
  ctx.db.tx(() => {
    const k = ctx.db.get<Row>('SELECT * FROM claims WHERE id = ?', id);
    if (!k) throw notFound('Khiếu nại');
    if (k.state !== i.from) throw conflict('STALE', 'Khiếu nại đã được xử lý, tải lại để xem');
    if (k.state !== 'open') throw conflict('CLAIM_DECIDED', 'Khiếu nại đã được xử lý');
    const o = load(ctx, k.order_id);
    const now = ctx.now();
    const day = shopDay(ctx, now);
    let payrollId: string | null = null;
    if (i.decision === 'accepted') {
      const cap = compensationCap(o.declared_value as number, getShop(ctx).maxCompensation);
      if (i.amount > cap) throw badRequest(`Bồi thường tối đa ${cap.toLocaleString('vi-VN')} đ (${o.declared_value > 0 ? 'giá trị hàng khai' : 'mức tối đa khi không khai giá trị'})`);
      if (i.deductAmount > i.amount) throw badRequest('Phần trừ tiền công không lớn hơn tiền bồi thường');
      if (i.deductAmount && !i.responsibleStaffId) throw badRequest('Chọn người chịu trách nhiệm');
      if (i.responsibleStaffId && i.deductAmount) {
        if (!ctx.db.get('SELECT 1 FROM staff WHERE id = ?', i.responsibleStaffId)) throw notFound('Nhân viên');
        assertOpen(ctx, day);
        payrollId = uuidv7();
        ctx.db.run(
          "INSERT INTO payroll_items(id, staff_id, day, kind, amount, note, created_by, created_at) VALUES (?,?,?,'penalty',?,?,?,?)",
          payrollId,
          i.responsibleStaffId,
          day,
          i.deductAmount,
          `Bồi thường đơn ${o.code}: ${i.reason}`,
          actor.userId,
          now,
        );
      }
    }
    ctx.db.run(
      'UPDATE claims SET state = ?, amount = ?, responsible_staff_id = ?, deduct_amount = ?, payroll_item_id = ?, reason = ?, decided_day = ?, decided_by = ?, decided_at = ? WHERE id = ?',
      i.decision,
      i.decision === 'accepted' ? i.amount : 0,
      i.decision === 'accepted' ? i.responsibleStaffId : null,
      i.decision === 'accepted' ? i.deductAmount : 0,
      payrollId,
      i.reason,
      day,
      actor.userId,
      now,
      id,
    );
    const note = `${i.decision === 'accepted' ? `Chấp nhận bồi thường ${i.amount.toLocaleString('vi-VN')} đ` : 'Từ chối khiếu nại'} (${CLAIM_KIND_LABELS[k.kind as 'loss']}): ${i.reason}`;
    event(ctx, actor, o.id, 'claim', null, null, note, { claimId: id });
    ctx.audit(actor, 'claim.decide', 'claim', id, i);
    // Thất lạc: kiện được bồi thường ghi thất lạc; không còn kiện nào thì đơn chuyển Thất lạc
    if (i.decision === 'accepted' && k.kind === 'loss' && ['new', 'in_hub', 'sorted', 'failed', 'returning'].includes(o.status)) {
      const lost = k.parcel_id ? parcelsOf(ctx, o.id).filter((p) => p.id === k.parcel_id) : parcelsOf(ctx, o.id).filter((p) => p.state !== 'delivered' && p.state !== 'returned');
      for (const p of lost.filter((x) => x.state !== 'lost')) {
        ctx.db.run("UPDATE parcels SET state = 'lost', trip_id = NULL, holder_staff_id = NULL, updated_at = ? WHERE id = ?", now, p.id);
        scan(ctx, actor, p, 'lost', null, null, i.reason);
      }
      if (parcelsOf(ctx, o.id).every((p) => p.state === 'lost')) {
        ctx.db.run('UPDATE orders SET trip_id = NULL WHERE id = ?', o.id);
        ctx.db.run("UPDATE trip_stops SET state = 'removed' WHERE order_id = ? AND state = 'pending'", o.id);
        setStatus(ctx, actor, o, 'lost', 'claim', 'Đơn thất lạc, đã chấp nhận bồi thường');
      }
    }
  });
  ctx.notify('orders', 'trips');
  return claimDtos(ctx, 'k.id = ?', id)[0]!;
}
