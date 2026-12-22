// SPDX-License-Identifier: GPL-3.0-or-later
// In khổ máy in nhiệt 80mm / 58mm: tem dán từng kiện (mã QR của kiện để quét nhận kho, quét lên xe), phiếu gửi hàng cho người gửi,
// bảng kê đối soát người gửi.
import { useEffect, type ReactNode } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { CLAIM_KIND_LABELS, FEE_PAYER_LABELS, INSPECT_LABELS, ORDER_STATUS_LABELS, PAY_METHOD_LABELS, TIME_SLOT_LABELS, type OrderDto, type PayoutDetailDto, type ShopDto } from '@delivery/shared';
import { api } from '../lib/api.ts';
import { autoPrint } from '../lib/print.ts';
import { t } from '../lib/i18n.ts';
import { fmtDateTime, fmtNum } from '../lib/format.ts';
import { QrImage } from '../components/QrImage.tsx';

const Line = ({ l, r, b }: { l: string; r: string; b?: boolean }) => (
  <div className={`row ${b ? 'b' : ''}`}>
    <span>{l}</span>
    <span>{r}</span>
  </div>
);
const money = (n: number) => `${fmtNum(n)} đ`;
const kgText = (g: number) => t('{n} kg', { n: fmtNum(Math.round(g / 100) / 10) });

function Paper({ shop, children }: { shop: ShopDto; children: ReactNode }) {
  const w = shop.paperWidth === '58' ? 58 : 80;
  return (
    <div className="receipt" style={{ width: `${w - 6}mm` }}>
      <style>{`
        @page { size: ${w}mm auto; margin: 0; }
        html, body, #root { height: auto; background: #fff; }
        body { margin: 0; }
        .receipt { margin: 0 auto; padding: 2mm 3mm; font-family: Arial, 'Segoe UI', sans-serif; font-size: ${w === 58 ? 10 : 12}px; color: #000; line-height: 1.3; }
        .receipt .c { text-align: center; }
        .receipt .b { font-weight: bold; }
        .receipt .big { font-size: ${w === 58 ? 13 : 16}px; font-weight: bold; }
        .receipt .code { font-size: ${w === 58 ? 16 : 20}px; font-weight: bold; letter-spacing: 1px; }
        .receipt .route { font-size: ${w === 58 ? 22 : 28}px; font-weight: bold; }
        .receipt hr { border: 0; border-top: 1px dashed #000; margin: 4px 0; }
        .receipt .row { display: flex; justify-content: space-between; gap: 4px; }
        .receipt .muted { font-size: 0.9em; }
        .receipt .label { page-break-after: always; break-after: page; padding-bottom: 2mm; }
        .receipt .label:last-child { page-break-after: auto; break-after: auto; }
        @media screen { body { background: #e2e8f0; } .receipt { background: #fff; margin: 16px auto; box-shadow: 0 1px 4px rgba(0,0,0,.2); } .receipt .label { border-bottom: 1px dashed #94a3b8; margin-bottom: 4mm; } }
      `}</style>
      {children}
    </div>
  );
}

const Head = ({ s }: { s: ShopDto }) => (
  <div className="c">
    <div className="big">{s.name}</div>
    {s.address && <div>{s.address}</div>}
    {s.phone && <div>{t('ĐT: {phone}', { phone: s.phone })}</div>}
  </div>
);

export default function PrintOrder() {
  const { id } = useParams();
  const [sp] = useSearchParams();
  const kind = sp.get('kind') === 'receipt' ? 'receipt' : 'label';
  const shop = useQuery({ queryKey: ['shop'], queryFn: () => api.get<ShopDto>('/shop') });
  const oq = useQuery({ queryKey: ['order', id], queryFn: () => api.get<OrderDto>(`/orders/${id}`) });
  const ready = !!shop.data && !!oq.data;
  useEffect(() => {
    if (ready) autoPrint();
  }, [ready]);
  if (!shop.data || !oq.data) return null;
  const s = shop.data;
  const o = oq.data;
  const n = o.parcelList.length;
  if (kind === 'label')
    return (
      <Paper shop={s}>
        {o.parcelList.map((p) => (
          <div key={p.id} className="label">
            <div className="row">
              <span className="b">{s.name}</span>
              <span className="route">{o.routeCode || o.routeName}</span>
            </div>
            <div className="c">
              <QrImage text={p.code} size={140} />
            </div>
            <div className="c code">{p.code}</div>
            <div className="c b">{t('Kiện {i}/{n}', { i: p.seq, n })} · {kgText(p.weightG)}</div>
            <hr />
            <div>
              {t('Người nhận')}: <b>{o.receiverName}</b> {o.receiverPhone}
            </div>
            <div className="b">{o.receiverAddress}</div>
            <div className="muted">
              {t(INSPECT_LABELS[o.inspect])}
              {o.callBefore ? ` · ${t('Gọi trước')}` : ''}
              {o.timeSlot !== 'any' ? ` · ${t(TIME_SLOT_LABELS[o.timeSlot])}` : ''}
            </div>
            <hr />
            <Line l={t('Thu người nhận')} r={money(o.collect)} b />
            <div className="muted">
              {t('Người gửi')}: {o.senderName} {o.senderPhone}
            </div>
            {o.deliveryNote && <div className="muted">{o.deliveryNote}</div>}
          </div>
        ))}
      </Paper>
    );
  return (
    <Paper shop={s}>
      <Head s={s} />
      <hr />
      <div className="c b">{t('PHIẾU GỬI HÀNG')}</div>
      <div className="c code">{o.code}</div>
      {o.status === 'cancelled' && <div className="c b">{t('ĐÃ HỦY')}</div>}
      <div className="c">
        <QrImage text={o.code} size={110} />
      </div>
      <div>
        {t('Ngày nhận')}: {fmtDateTime(o.createdAt)}
      </div>
      <div>
        {t('Người gửi')}: <b>{o.senderName}</b> {o.senderPhone}
      </div>
      <hr />
      <div>
        {t('Người nhận')}: <b>{o.receiverName}</b> {o.receiverPhone}
      </div>
      <div>{o.receiverAddress}</div>
      <div>
        {t('Tuyến')}: {o.routeName}
      </div>
      {o.content && (
        <div>
          {t('Nội dung hàng')}: {o.content}
        </div>
      )}
      <hr />
      {o.parcelList.map((p) => (
        <Line key={p.id} l={p.code} r={kgText(p.weightG)} />
      ))}
      <Line l={t('Trọng lượng tính cước')} r={kgText(o.chargeG)} />
      <hr />
      <Line l={t('Phí vận chuyển')} r={money(o.shipping)} />
      {o.codFee > 0 && <Line l={t('Phí thu hộ')} r={money(o.codFee)} />}
      {o.expressFee > 0 && <Line l={t('Phụ phí giao nhanh')} r={money(o.expressFee)} />}
      {o.surcharge > 0 && <Line l={t('Phụ phí')} r={money(o.surcharge)} />}
      {o.discount > 0 && <Line l={t('Giảm phí')} r={`-${money(o.discount)}`} />}
      <Line l={t('Tổng phí')} r={money(o.feeTotal)} b />
      <div className="muted">{t(FEE_PAYER_LABELS[o.feePayer])}</div>
      {o.feePaid > 0 && <Line l={t('Đã trả phí')} r={money(o.feePaid)} />}
      <Line l={t('Tiền thu hộ (COD)')} r={money(o.cod)} b />
      {o.declaredValue > 0 && <Line l={t('Giá trị hàng khai')} r={money(o.declaredValue)} />}
      <div>
        {t('Trạng thái')}: {t(ORDER_STATUS_LABELS[o.status])}
      </div>
      {s.intakeTerms && (
        <>
          <hr />
          <div className="muted">{s.intakeTerms}</div>
        </>
      )}
      <hr />
      {s.receiptFooter && <div className="c">{s.receiptFooter}</div>}
    </Paper>
  );
}

export function PrintPayout() {
  const { id } = useParams();
  const shop = useQuery({ queryKey: ['shop'], queryFn: () => api.get<ShopDto>('/shop') });
  const pq = useQuery({ queryKey: ['payout', id], queryFn: () => api.get<PayoutDetailDto>(`/payouts/${id}`) });
  const ready = !!shop.data && !!pq.data;
  useEffect(() => {
    if (ready) autoPrint();
  }, [ready]);
  if (!shop.data || !pq.data) return null;
  const s = shop.data;
  const p = pq.data;
  return (
    <Paper shop={s}>
      <Head s={s} />
      <hr />
      <div className="c b">{t('BẢNG KÊ ĐỐI SOÁT')}</div>
      <div className="c code">{p.code}</div>
      <div>
        {t('Ngày')}: {fmtDateTime(p.at)}
      </div>
      <div>
        {t('Người gửi')}: <b>{p.name}</b> {p.phone}
      </div>
      {p.bank && <div className="muted">{p.bank}</div>}
      <hr />
      {p.lines.map((l) => (
        <div key={l.orderId}>
          <Line l={`${l.orderCode} · ${t(ORDER_STATUS_LABELS[l.status])}`} r={money(l.amount)} />
          <div className="muted">
            {[l.cod ? `${t('COD')} ${money(l.cod)}` : '', l.fee ? `${t('Phí')} -${money(l.fee)}` : '', l.returnFee ? `${t('Phí hoàn')} -${money(l.returnFee)}` : '', l.feePaid ? `${t('Đã trả phí')} +${money(l.feePaid)}` : '']
              .filter(Boolean)
              .join(' · ')}
          </div>
        </div>
      ))}
      {p.claims.map((k) => (
        <Line key={k.claimId} l={`${k.orderCode} · ${t(CLAIM_KIND_LABELS[k.kind])}`} r={money(k.amount)} />
      ))}
      <hr />
      <Line l={t('Số đơn')} r={String(p.orders)} />
      <Line l={p.amount >= 0 ? t('Chuyển trả người gửi') : t('Người gửi nộp')} r={money(Math.abs(p.amount))} b />
      <div className="muted">{t(PAY_METHOD_LABELS[p.method])}</div>
      {p.note && <div className="muted">{p.note}</div>}
      <hr />
      <div className="row">
        <span>{t('Người lập')}</span>
        <span>{t('Người gửi')}</span>
      </div>
      <div style={{ height: '14mm' }} />
    </Paper>
  );
}
