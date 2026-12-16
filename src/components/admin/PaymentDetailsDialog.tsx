'use client';

import { useEffect, useState, useTransition } from 'react';
import { createPortal } from 'react-dom';
import { getPaymentDetails, verifyPayment, type PaymentDetails } from '@/actions/admin-payments';
import { formatTaka } from '@/lib/format';
import { formatBdPhone } from '@/lib/phone';
import { Icon } from '../icons';
import { notify } from './Toaster';

const WALLET: Record<string, { name: string; colour: string }> = {
  bkash: { name: 'bKash', colour: '#e2136e' },
  nagad: { name: 'Nagad', colour: '#f6921e' },
};
const STATUS: Record<string, { text: string; cls: string }> = {
  paid: { text: 'Paid', cls: 'bg-ok/10 text-ok' },
  pending: { text: 'To check', cls: 'bg-warn/10 text-warn' },
  failed: { text: 'Not received', cls: 'bg-bad/10 text-bad' },
};

/**
 * Orders list: the bKash / Nagad tag opens this popup with what the customer
 * sent: their phone, the amount, the number they paid from, the Transaction
 * ID and their screenshot (if they added one). Staff who can edit orders mark
 * it received or not received here.
 */
export function PaymentDetailsDialog({ orderId, canEdit, onClose, onChanged }: { orderId: string; canEdit: boolean; onClose: () => void; onChanged: () => void }) {
  const [d, setD] = useState<PaymentDetails | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    let live = true;
    getPaymentDetails(orderId).then((r) => { if (live) { if (r.ok) setD(r.details); else setError(r.message); } }).catch(() => live && setError('Could not load the payment.'));
    return () => { live = false; };
  }, [orderId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') (zoom ? setZoom(false) : onClose()); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [zoom, onClose]);

  const copy = (label: string, text: string) => {
    navigator.clipboard?.writeText(text).then(() => { setCopied(label); setTimeout(() => setCopied(null), 1400); }).catch(() => {});
  };
  const act = (received: boolean) => start(async () => {
    const r = await verifyPayment(orderId, received);
    notify(r.ok, r.message);
    if (r.ok) { onChanged(); onClose(); }
  });

  const wallet = d ? WALLET[d.method] : null;
  const st = d ? STATUS[d.status] ?? STATUS.pending! : null;

  return createPortal(
    <div className="eh fixed inset-0 z-50 grid place-items-center bg-night/50 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="pay-title" onClick={onClose}>
      <div className="max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-2xl bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-3 border-b border-line px-5 py-4">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-[11px] font-extrabold text-white" style={{ background: wallet?.colour ?? 'var(--brand)' }}>{wallet?.name ?? '৳'}</span>
          <div className="min-w-0 flex-1">
            <h2 id="pay-title" className="font-bold leading-tight">{wallet?.name ?? 'Online'} payment</h2>
            <p className="text-[12.5px] text-muted">{d ? `Order ${d.publicRef} · ${d.mode === 'merchant' ? 'automatic (gateway)' : 'Send Money (manual)'}` : 'Loading…'}</p>
          </div>
          {st && <span className={`rounded-md px-2 py-0.5 text-[12px] font-semibold ${st.cls}`}>{st.text}</span>}
          <button type="button" onClick={onClose} className="grid h-9 w-9 place-items-center rounded-full hover:bg-soft" aria-label="Close"><Icon name="x" size={18} /></button>
        </div>

        {error && <p className="p-5 text-sm text-bad" role="alert">{error}</p>}
        {!d && !error && <div className="space-y-3 p-5" aria-busy="true">{[0, 1, 2].map((i) => <div key={i} className="h-10 animate-pulse rounded-lg bg-soft" />)}</div>}

        {d && (
          <div className="space-y-4 p-5">
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl bg-soft px-3 py-2.5">
                <p className="text-[11.5px] text-muted">Amount</p>
                <p className="font-mono text-lg font-bold">{formatTaka(d.total)}</p>
                {d.paid > 0 && <p className="text-[11px] text-ok">Paid {formatTaka(d.paid)}</p>}
              </div>
              <div className="rounded-xl bg-soft px-3 py-2.5">
                <p className="text-[11.5px] text-muted">Customer</p>
                <p className="truncate text-[13.5px] font-semibold">{d.customerName}</p>
                <a href={`tel:${d.customerPhone}`} className="font-mono text-[12.5px] text-brand underline">{formatBdPhone(d.customerPhone)}</a>
              </div>
            </div>

            <dl className="divide-y divide-line rounded-xl border border-line text-[13.5px]">
              <div className="flex items-center justify-between gap-3 px-3 py-2.5">
                <dt className="text-muted">Paid from</dt>
                <dd className="flex items-center gap-2 font-mono font-semibold">
                  {d.sender ? formatBdPhone(d.sender) : '—'}
                  {d.sender && <button type="button" onClick={() => copy('sender', d.sender!)} className="text-[11px] font-sans font-semibold text-brand">{copied === 'sender' ? 'Copied' : 'Copy'}</button>}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3 px-3 py-2.5">
                <dt className="text-muted">Transaction ID</dt>
                <dd className="flex items-center gap-2 font-mono font-bold tracking-wide">
                  {d.trxId ?? '—'}
                  {d.trxId && <button type="button" onClick={() => copy('trx', d.trxId!)} className="text-[11px] font-sans font-semibold text-brand">{copied === 'trx' ? 'Copied' : 'Copy'}</button>}
                </dd>
              </div>
            </dl>

            {/* Settings → Payments → bKash / Nagad cashback: what goes back to the customer, a cost in Accounting. */}
            {d.cashback !== null && d.cashback > 0 && (
              <p className="flex items-start gap-2 rounded-xl bg-[color-mix(in_oklab,var(--brand)_8%,white)] px-3 py-2.5 text-[12.5px] leading-relaxed ring-1 ring-brand/15">
                <Icon name="gift" size={16} className="mt-0.5 shrink-0 text-brand" />
                <span>
                  <b>{wallet?.name ?? 'Wallet'} cashback {formatTaka(d.cashback)}</b>
                  {d.paid > 0 && <> ({Math.round((d.cashback / d.paid) * 1000) / 10}% of {formatTaka(d.paid)})</>} — counted as a cost in Accounting, so profit uses {formatTaka(Math.max(d.paid - d.cashback, 0))}.
                </span>
              </p>
            )}

            <div>
              <p className="mb-1.5 text-[12.5px] font-semibold">Screenshot</p>
              {d.proofUrl ? (
                <button type="button" onClick={() => setZoom(true)} className="group relative block w-full overflow-hidden rounded-xl border border-line bg-soft" title="Click to see it full size">
                  {/* eslint-disable-next-line @next/next/no-img-element -- a private, short-lived link */}
                  <img src={d.proofUrl} alt="Payment screenshot from the customer" className="max-h-72 w-full object-contain" />
                  <span className="absolute bottom-2 right-2 rounded-md bg-night/70 px-2 py-0.5 text-[11px] font-semibold text-white">Click to enlarge</span>
                </button>
              ) : (
                <p className="rounded-xl border border-dashed border-line px-3 py-4 text-center text-[12.5px] text-muted">The customer did not add a screenshot.</p>
              )}
            </div>

            {canEdit && d.mode === 'manual' && d.status !== 'paid' && (
              <div className="space-y-2 border-t border-line pt-4">
                <p className="text-[12.5px] text-muted">Check this Transaction ID in your {wallet?.name ?? 'wallet'} app, then:</p>
                <div className="flex gap-2">
                  <button type="button" disabled={pending} onClick={() => act(true)} className="btn btn-primary btn-sm flex-1">Payment received</button>
                  {d.status !== 'failed' && <button type="button" disabled={pending} onClick={() => act(false)} className="btn btn-outline btn-sm flex-1">Not received</button>}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {zoom && d?.proofUrl && (
        <div className="fixed inset-0 z-[60] grid place-items-center bg-black/85 p-4" onClick={(e) => { e.stopPropagation(); setZoom(false); }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- a private, short-lived link */}
          {/* Phone-sized: a payment slip is a phone screenshot, so it is shown about as big as on a phone. */}
          <div className="flex max-h-full w-full max-w-[24rem] flex-col items-center gap-3" onClick={(e) => e.stopPropagation()}>
            <img src={d.proofUrl} alt="Payment screenshot" className="max-h-[78vh] w-full rounded-xl bg-white object-contain shadow-2xl" />
            <div className="flex gap-2">
              <a href={d.proofUrl} target="_blank" rel="noopener noreferrer" className="btn btn-sm bg-white/15 text-white hover:bg-white/25"><Icon name="external" size={15} /> Open original</a>
              <button type="button" onClick={() => setZoom(false)} className="btn btn-sm bg-white text-ink">Close</button>
            </div>
          </div>
          <button type="button" className="absolute right-4 top-4 grid h-10 w-10 place-items-center rounded-full bg-white/15 text-white" aria-label="Close"><Icon name="x" size={20} /></button>
        </div>
      )}
    </div>,
    document.body,
  );
}
