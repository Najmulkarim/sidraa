'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useOptimistic, useState, useTransition } from 'react';
import { bulkSendToCourier, refreshCourierStatus } from '@/actions/admin-courier';
import { addNote, assignOrder, bulkStatus, deleteOrder, getOrderLogs, quickStatus, restoreOrder, setShippedDone, type OrderLog } from '@/actions/admin-orders';
import { COURIER_LABEL, courierStatusLabel, type CourierName } from '@/lib/courier/types';
import { formatDateTime, formatTaka, toNumber } from '@/lib/format';
import { isPickupCancelled, nextStatusesFor, STATUS_LABEL, type OrderStatus } from '@/lib/order-status';
import type { ActionState, Staff } from '@/lib/types';
import { Icon } from '../icons';
import { ProductImage } from '../shop/ProductImage';
import { OrderEditDialog } from './OrderEditDialog';
import { OrderItemsDialog } from './OrderItemsDialog';
import { CustomerRateButton } from './CustomerRateButton';
import { getCourierRates, type CourierRate } from '@/actions/admin-customer-history';
import { DuplicateOrderButton } from './DuplicateOrderButton';
import { CopyId } from './CourierParcels';
import { PaymentDetailsDialog } from './PaymentDetailsDialog';
import { SendCourierDialog } from './SendCourierDialog';
import { notify } from './Toaster';
import { orderWhatsappText } from '@/lib/whatsapp';
import { WhatsAppSendDialog } from './WhatsAppSendDialog';

export type OrderRow = {
  id: string;
  public_ref: string;
  status: OrderStatus;
  customer_name: string;
  customer_phone: string;
  address: string;
  area: string | null;
  district: string;
  note: string | null;
  total: number | string;
  delivery_charge?: number | string;
  paid_amount: number | string;
  payment_method?: string;
  payment_status?: string;
  assigned_to: string | null;
  deleted_at: string | null;
  created_at: string;
  last_note: string | null;
  source: string;
  courier: CourierName | null;
  courier_consignment_id: string | null;
  courier_tracking_code: string | null;
  courier_status: string | null;
  courier_error: string | null;
  /** When the parcel left the house ("Shipped done"). */
  dispatched_at?: string | null;
  /** Ordered from this landing page (/offer/…). */
  landing_slug?: string | null;
  items: OrderItemInfo[];
};

export type OrderItemInfo = { id: string; product_name: string; sku: string; variant_label: string; unit_price: number; quantity: number; image: string | null };

export type Stat = { delivered: number; failed: number; orders: number };
export type CourierOptions = { default_courier: CourierName | null; steadfast: boolean; pathao: boolean };
export type TablePerms = { courier: boolean; del: boolean; edit: boolean };

const SOURCE_SHORT: Record<string, string> = { phone: 'Phone', facebook: 'Facebook', whatsapp: 'WhatsApp', instagram: 'Instagram', other: 'Manual' };

const STATUS_STYLE: Record<OrderStatus, string> = {
  pending: 'bg-[#eef2ff] text-[#4338ca]',
  confirmed: 'bg-tint text-brand',
  processing: 'bg-[#ecfeff] text-[#0e7490]',
  hold: 'bg-[#fef3c7] text-[#92400e]',
  ship_later: 'bg-[#f5f3ff] text-[#6d28d9]',
  shipped: 'bg-[#e0f2fe] text-[#0369a1]',
  delivered: 'bg-[#dcfce7] text-[#15803d]',
  cancelled: 'bg-[#fee2e2] text-[#b91c1c]',
  returned: 'bg-[#ffedd5] text-[#c2410c]',
  lost: 'bg-[#f3f4f6] text-[#374151]',
  fake: 'bg-[#1f1d2b] text-white',
};

// The % beside the phone (own orders); click for the record by courier.
const SHOW_DELIVERY_RECORD = true;

function successRate(s: Stat | undefined): { text: string; tone: string; title: string } {
  const finished = (s?.delivered ?? 0) + (s?.failed ?? 0);
  if (!s || finished === 0) return { text: 'New', tone: 'text-muted', title: 'No finished orders from this number yet' };
  const pct = Math.round((s.delivered / finished) * 100);
  return {
    text: `${pct}%`,
    tone: pct >= 80 ? 'text-ok' : pct >= 50 ? 'text-warn' : 'text-bad',
    title: `${s.delivered} delivered, ${s.failed} returned/cancelled/fake out of ${s.orders} orders from this number`,
  };
}

/** The % from all couriers (BD Courier); falls back to this shop's own % while loading or when the lookup fails. */
function courierRate(c: CourierRate | undefined, own: { text: string; tone: string; title: string }) {
  if (!c) return own;
  if (c.pct === null) return { text: 'New', tone: 'text-muted', title: `No finished parcels with any courier yet (${c.total} in total)` };
  return {
    text: `${c.pct}%`,
    tone: c.pct >= 80 ? 'text-ok' : c.pct >= 50 ? 'text-warn' : 'text-bad',
    title: `All couriers: ${c.delivered} delivered, ${c.failed} returned out of ${c.total} parcels`,
  };
}

const LOOKUP_STATUSES = new Set(['pending', 'confirmed', 'processing', 'hold', 'ship_later']);

const waLink = (phone: string) => `https://wa.me/88${phone}`;
/** Confirmed, Ready to deliver and In courier: the WhatsApp button opens the chat with the order message written. */
const WA_MESSAGE_STATUSES: OrderStatus[] = ['confirmed', 'processing', 'shipped'];

/** Click to copy (order number, name, phone, address); a short note says it worked. */
function Copy({ text, what, className = '', children }: { text: string; what: string; className?: string; children: React.ReactNode }) {
  return (
    <button
      type="button"
      title={`Click to copy the ${what}`}
      onClick={async () => {
        try { await navigator.clipboard.writeText(text); notify(true, `${what[0]!.toUpperCase()}${what.slice(1)} copied: ${text}`); }
        catch { notify(false, 'Could not copy — the browser blocked it.'); }
      }}
      className={`cursor-copy rounded text-left decoration-dotted underline-offset-2 hover:text-brand hover:underline ${className}`}
    >
      {children}
    </button>
  );
}

export function OrdersTable({
  orders,
  stats,
  staff,
  deletedTab,
  tab = 'all',
  perms,
  couriers,
  blocked = [],
  wa,
}: {
  orders: OrderRow[];
  stats: Record<string, Stat>;
  staff: Staff[];
  deletedTab: boolean;
  tab?: string;
  perms: TablePerms;
  couriers: CourierOptions | null;
  blocked?: string[];
  wa?: { store: string; site: string; text: string | null };
}) {
  const blockedSet = new Set(blocked);
  const router = useRouter();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  // Only Ready to deliver orders can go to a courier.
  const sendable = orders.filter((o) => selected.has(o.id) && o.status === 'processing' && !o.courier_consignment_id).map((o) => o.id);
  // In courier orders still in the house / already gone out.
  const leaving = orders.filter((o) => selected.has(o.id) && !o.deleted_at && o.status === 'shipped' && !o.dispatched_at).map((o) => o.id);
  const gone = orders.filter((o) => selected.has(o.id) && !o.deleted_at && o.status === 'shipped' && o.dispatched_at).map((o) => o.id);
  const [busy, startTransition] = useTransition();
  // All-courier % (BD Courier) only for orders not yet sent to a courier: that is when it
  // helps decide, and it keeps the daily search limit for them. Others show this shop's %.
  const [courierRates, setCourierRates] = useState<Record<string, CourierRate>>({});
  const phoneKey = [...new Set(orders.filter((o) => !o.deleted_at && LOOKUP_STATUSES.has(o.status)).map((o) => o.customer_phone))].join(',');
  useEffect(() => {
    if (!SHOW_DELIVERY_RECORD || !phoneKey) return;
    let live = true;
    getCourierRates(phoneKey.split(',')).then((r) => { if (live) setCourierRates((old) => ({ ...old, ...r })); }).catch(() => {});
    return () => { live = false; };
  }, [phoneKey]);
  const [editing, setEditing] = useState<OrderRow | null>(null);
  const [sending, setSending] = useState<OrderRow | null>(null);
  const readyCouriers = (['steadfast', 'pathao'] as CourierName[]).filter((c) => couriers?.[c]);
  const [bulkCourier, setBulkCourier] = useState<CourierName>(couriers?.default_courier && couriers[couriers.default_courier] ? couriers.default_courier : readyCouriers[0] ?? 'steadfast');
  const [notesFor, setNotesFor] = useState<OrderRow | null>(null);
  // The note opened in a pop-up to read in full.
  const [noteView, setNoteView] = useState<OrderRow | null>(null);
  // The bKash / Nagad tag opens the payment popup for that order.
  const [payView, setPayView] = useState<string | null>(null);
  const [waSend, setWaSend] = useState<{ name: string; phone: string; text: string } | null>(null);
  const [armed, setArmed] = useState<string | null>(null); // "fake:<id>" / "delete:<id>" waiting for a second click
  const [bulkPick, setBulkPick] = useState<string>('');

  // Selection is per page; drop it when the list changes.
  const ids = orders.map((o) => o.id).join();
  useEffect(() => setSelected(new Set()), [ids]);

  const flash = (r: ActionState) => {
    notify(r.ok, r.message ?? (r.ok ? 'Saved.' : 'Something went wrong.'));
  };
  // A status picked in the table shows at once; the saved list replaces it when the server answers.
  const [optimistic, setOptimistic] = useOptimistic<Record<string, string>, [string, string]>({}, (cur, [id, st]) => ({ ...cur, [id]: st }));
  // The actions revalidate the orders page themselves, so the fresh list comes back with
  // the answer: no extra router.refresh() (that loaded the whole page a second time).
  const run = (fn: () => Promise<ActionState>, show?: [string, string]) =>
    startTransition(async () => {
      if (show) setOptimistic(show);
      const r = await fn();
      flash(r);
      // Done: start the next job with a fresh selection.
      setSelected(new Set());
    });
  const arm = (key: string, then: () => void) => {
    if (armed === key) {
      setArmed(null);
      then();
    } else {
      setArmed(key);
      setTimeout(() => setArmed((a) => (a === key ? null : a)), 3000);
    }
  };

  const allOnPage = orders.length > 0 && orders.every((o) => selected.has(o.id));
  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const staffName = new Map(staff.map((s) => [s.user_id, s.full_name]));
  const closeEdit = useCallback(() => setEditing(null), []);
  const closeSend = useCallback(() => setSending(null), []);

  // The bulk "Move to" list: only the moves every selected order can make — the same choices as each row's status menu.
  const chosen = orders.filter((o) => selected.has(o.id) && !o.deleted_at);
  const movesOf = (o: OrderRow): { value: string; label: string }[] => [
    ...(o.status === 'shipped' ? [o.dispatched_at ? { value: 'shipped_back', label: STATUS_LABEL.shipped } : { value: 'shipped_done', label: 'Shipped done' }] : []),
    ...nextStatusesFor(o.status, o.courier_status).map((st) => ({ value: st as string, label: STATUS_LABEL[st] })),
  ];
  const bulkMoves = chosen.length === 0 ? [] : chosen.slice(1).reduce((acc, o) => {
    const ok = new Set(movesOf(o).map((m) => m.value));
    return acc.filter((m) => ok.has(m.value));
  }, movesOf(chosen[0]!));
  const bulkTo = bulkMoves.some((m) => m.value === bulkPick) ? bulkPick : bulkMoves[0]?.value ?? '';

  return (
    <>
      {selected.size > 0 && (
        <div className="sticky top-14 z-10 mb-3 flex flex-wrap items-center gap-3 rounded-xl border border-brand/30 bg-tint px-4 py-2.5 text-[13px]" role="region" aria-label="Bulk actions">
          <strong className="text-brand">{selected.size} selected</strong>
          {!deletedTab && (
            <>
              <label htmlFor="bulk-status" className="text-muted">Move to</label>
              <select id="bulk-status" className="input min-h-9 w-auto py-1" value={bulkTo} disabled={bulkMoves.length === 0} onChange={(e) => setBulkPick(e.target.value)}>
                {bulkMoves.length === 0 && <option value="">No move fits all selected</option>}
                {bulkMoves.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
              </select>
              <button type="button" className="btn btn-primary btn-sm" disabled={busy || !bulkTo}
                onClick={() => run(() => (bulkTo === 'shipped_done' || bulkTo === 'shipped_back' ? setShippedDone([...selected], bulkTo === 'shipped_done') : bulkStatus([...selected], bulkTo)))}>Apply</button>
            </>
          )}
          {!deletedTab && perms.courier && readyCouriers.length > 0 && sendable.length > 0 && (
            <span className="flex items-center gap-1.5 border-l border-brand/20 pl-3">
              <label htmlFor="bulk-courier" className="text-muted">Send to</label>
              <select id="bulk-courier" className="input min-h-9 w-auto py-1" value={bulkCourier} onChange={(e) => setBulkCourier(e.target.value as CourierName)}>
                {readyCouriers.map((c) => <option key={c} value={c}>{COURIER_LABEL[c]}</option>)}
              </select>
              <button type="button" className="btn btn-outline btn-sm" disabled={busy || sendable.length > 50} title={sendable.length > 50 ? 'At most 50 at a time' : undefined} onClick={() => run(() => bulkSendToCourier(sendable, bulkCourier))}>
                <Icon name="send" size={14} /> Send {sendable.length}
              </button>
            </span>
          )}
          {!deletedTab && leaving.length > 0 && (
            <button type="button" className="btn btn-sm border-0 bg-ok text-white hover:opacity-90" disabled={busy} title="The parcels have left the house" onClick={() => run(() => setShippedDone(leaving, true))}>
              <Icon name="check" size={15} /> Shipped done {leaving.length}
            </button>
          )}
          {!deletedTab && tab === 'shipped_done' && gone.length > 0 && (
            <button type="button" className="btn btn-outline btn-sm" disabled={busy} title="Move back to In courier" onClick={() => run(() => setShippedDone(gone, false))}>
              Undo shipped done {gone.length}
            </button>
          )}
          <Link href={`/admin/orders/slips?ids=${[...selected].join(',')}`} target="_blank" className="btn btn-outline btn-sm"><Icon name="printer" size={15} /> Print slips</Link>
          <button type="button" className="ml-auto text-muted underline" onClick={() => setSelected(new Set())}>Clear</button>
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border border-line bg-white">
        <table className="w-full min-w-[1220px] border-collapse text-[12.5px]">
          <thead>
            <tr className="border-b border-line bg-soft text-left text-[11px] font-semibold uppercase tracking-wide text-muted">
              <th className="w-10 px-3 py-3">
                <input type="checkbox" aria-label="Select all on this page" checked={allOnPage} onChange={() => setSelected(allOnPage ? new Set() : new Set(orders.map((o) => o.id)))} className="h-4 w-4 accent-[var(--brand)]" />
              </th>
              <th className="px-3 py-3">Order</th>
              <th className="px-3 py-3">Customer</th>
              <th className="px-3 py-3">Product</th>
              <th className="px-3 py-3">Amount</th>
              <th className="px-3 py-3">Status</th>
              <th className="px-3 py-3">Courier</th>
              <th className="px-3 py-3">Notes</th>
              <th className="px-3 py-3">Employee</th>
              <th className="px-3 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {orders.length === 0 && (
              <tr><td colSpan={10} className="py-16 text-center text-muted">No orders match these filters.</td></tr>
            )}
            {orders.map((o) => {
              const rate = courierRate(courierRates[o.customer_phone], successRate(stats[o.customer_phone]));
              const total = toNumber(o.total);
              const paid = toNumber(o.paid_amount);
              const due = Math.max(0, total - paid);
              const next = nextStatusesFor(o.status, o.courier_status);
              const can = (s: OrderStatus) => !o.deleted_at && next.includes(s);
              return (
                <tr key={o.id} className={`border-b border-line align-top last:border-0 hover:bg-soft/60 ${selected.has(o.id) ? 'bg-tint/60' : ''}`}>
                  <td className="px-3 py-4">
                    <input type="checkbox" aria-label={`Select ${o.public_ref}`} checked={selected.has(o.id)} onChange={() => toggle(o.id)} className="h-4 w-4 accent-[var(--brand)]" />
                  </td>
                  <td className="px-3 py-4">
                    <span className="flex items-center gap-1.5"><Copy text={o.public_ref} what="order number" className="whitespace-nowrap font-mono text-[12.5px] font-bold text-ink">{o.public_ref}</Copy>
                      <Link href={`/admin/orders/${o.id}`} className="grid h-5 w-5 place-items-center rounded border border-line text-muted hover:border-brand hover:text-brand" title="Open this order" aria-label={`Open order ${o.public_ref}`}><Icon name="eye" size={12} /></Link></span>
                    <p className="mt-1 whitespace-nowrap font-mono text-[11px] text-muted">{formatDateTime(o.created_at)}</p>
                    {o.landing_slug && <span className="mt-1 mr-1 inline-block rounded bg-[#fce7f3] px-1.5 text-[10.5px] font-semibold text-[#be185d]" title={`Ordered from sidraabd.com/offer/${o.landing_slug}`}>Offer page</span>}
                    {/* Made by staff (not the website): "Manual order"; where it came from shows on hover. */}
                    {o.source !== 'website' && <span className="mt-1 inline-block rounded bg-[#eef2ff] px-1.5 text-[10.5px] font-semibold text-[#4338ca]" title={`Manual order · came from ${SOURCE_SHORT[o.source] ?? o.source}`}>Manual order</span>}
                  </td>
                  <td className="max-w-[270px] px-3 py-4">
                    <p className="flex items-center gap-1.5 font-semibold"><Icon name="user" size={13} className="text-muted" /><Copy text={o.customer_name} what="name">{o.customer_name}</Copy>
                      <Link href={`/admin/customers/${o.customer_phone}`} className="shrink-0 whitespace-nowrap rounded-full bg-tint px-2 py-0.5 text-[11px] font-bold text-brand hover:bg-brand hover:text-white" title="See all orders from this customer">{stats[o.customer_phone]?.orders ?? 1} order{(stats[o.customer_phone]?.orders ?? 1) === 1 ? '' : 's'}</Link></p>
                    <p className="mt-1 flex items-center gap-1.5 whitespace-nowrap">
                      <Icon name="phone" size={13} className="text-muted" />
                      <Copy text={o.customer_phone} what="phone number" className="font-mono">{o.customer_phone}</Copy>
                      {SHOW_DELIVERY_RECORD && <CustomerRateButton phone={o.customer_phone} name={o.customer_name} text={rate.text} tone={rate.tone} title={`${rate.title}. Click for the record by courier.`} />}
                      {blockedSet.has(o.customer_phone) && <span className="rounded bg-bad px-1 text-[10px] font-bold text-white" title="This number is on the block list">Blocked</span>}
                      {wa && WA_MESSAGE_STATUSES.includes(o.status) ? (
                        <button type="button" onClick={() => setWaSend({ name: o.customer_name, phone: o.customer_phone, text: orderWhatsappText(o, wa) })}
                          className="flex h-5 items-center justify-center gap-1 rounded-full bg-[#25d366] px-1.5 text-[10.5px] font-bold text-white"
                          title="Send the order confirmed message on WhatsApp" aria-label={`Send the order message to ${o.customer_name} on WhatsApp`}>
                          <Icon name="whatsapp" size={12} strokeWidth={2} /><span>Send</span>
                        </button>
                      ) : (
                        <a href={waLink(o.customer_phone)} target="_blank" rel="noopener noreferrer" className="grid h-5 w-5 place-items-center rounded-full bg-[#25d366] text-white" title="Chat on WhatsApp" aria-label={`WhatsApp ${o.customer_name}`}>
                          <Icon name="whatsapp" size={12} strokeWidth={2} />
                        </a>
                      )}
                    </p>
                    <p className="mt-1 flex gap-1.5 text-[11.5px] leading-snug text-muted">
                      <Icon name="pin" size={13} className="mt-0.5 shrink-0" />
                      <Copy text={`${o.address}${o.area ? `, ${o.area}` : ''}, ${o.district}`} what="address">{o.address}{o.area ? `, ${o.area}` : ''}, {o.district}</Copy>
                    </p>
                  </td>
                  <td className="px-3 py-4">
                    <OrderItemsDialog items={o.items} orderRef={o.public_ref}>
                    {/* One overlapping row (never wraps): stays short on phones too; click for the full list. */}
                    <div className="flex w-max items-center -space-x-3">
                      {o.items.slice(0, 3).map((i) => (
                        <span key={i.id} className="relative block h-11 w-11 shrink-0 overflow-hidden rounded-lg border-2 border-white bg-tint shadow-sm ring-1 ring-line transition group-hover/items:ring-brand" title={`${i.product_name}${i.variant_label ? ` (${i.variant_label})` : ''} × ${i.quantity}`}>
                          <ProductImage path={i.image} alt={i.product_name} sizes="44px" />
                          {i.quantity > 1 && <span className="absolute bottom-0 right-0 rounded-tl-md bg-night px-1 text-[9px] font-bold text-white">×{i.quantity}</span>}
                        </span>
                      ))}
                      {o.items.length > 3 && <span className="relative grid h-11 w-11 shrink-0 place-items-center rounded-lg border-2 border-white bg-night text-[12px] font-bold text-white ring-1 ring-line">+{o.items.length - 3}</span>}
                    </div>
                    </OrderItemsDialog>
                  </td>
                  <td className="whitespace-nowrap px-3 py-4 font-mono">
                    <p className="text-[13.5px] font-bold">{formatTaka(total)}</p>
                    <p className="text-[11px] text-muted">Paid {formatTaka(paid)}</p>
                    {o.payment_method && o.payment_method !== 'cod' && (
                      <button type="button" onClick={() => setPayView(o.id)} title="See the payment: number, amount, Transaction ID and screenshot" className={`mt-0.5 flex w-fit items-center gap-1 rounded px-1.5 text-[10.5px] font-bold text-white transition hover:brightness-110 hover:ring-2 hover:ring-offset-1 ${o.payment_status === 'paid' ? 'bg-ok' : o.payment_status === 'failed' ? 'bg-bad' : o.payment_method === 'bkash' ? 'bg-[#e2136e]' : 'bg-[#f6921e]'}`}>
                        {o.payment_method === 'bkash' ? 'bKash' : 'Nagad'} · {o.payment_status === 'paid' ? 'paid' : o.payment_status === 'failed' ? 'not paid' : 'check'}
                        <Icon name="eye" size={11} />
                      </button>
                    )}
                    {['cancelled', 'fake', 'returned', 'lost'].includes(o.status) ? (
                      <p className="text-[11px] font-semibold text-muted">Not collected</p>
                    ) : (
                      <p className={`text-[11px] font-semibold ${due > 0 ? 'text-brand' : 'text-ok'}`}>Due {formatTaka(due)}</p>
                    )}
                    <p className="text-[10.5px] text-muted">COD</p>
                  </td>
                  <td className="px-3 py-4">
                    {o.deleted_at ? (
                      <span className="inline-flex rounded-full bg-[#f3f4f6] px-2.5 py-1 text-[11px] font-semibold text-muted">Deleted · {STATUS_LABEL[o.status]}</span>
                    ) : next.length === 0 ? (
                      <span className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-semibold ${STATUS_STYLE[o.status]}`}>● {o.status === 'cancelled' && isPickupCancelled(o.courier_status) ? 'Pickup cancelled' : STATUS_LABEL[o.status]}</span>
                    ) : (
                      <select
                        aria-label={`Status of ${o.public_ref}`}
                        value={optimistic[o.id] ?? o.status}
                        disabled={busy}
                        onChange={(e) => {
                          const v = e.target.value;
                          // "Shipped done" is not a status of its own: the order stays In courier, marked as gone out.
                          if (v === 'shipped_done' || v === 'shipped_back') run(() => setShippedDone([o.id], v === 'shipped_done'));
                          else run(() => quickStatus(o.id, v), [o.id, v]);
                        }}
                        className={`cursor-pointer rounded-full border-0 py-1 pl-2.5 pr-6 text-[11px] font-semibold outline-none focus:ring-2 focus:ring-brand/40 ${o.status === 'shipped' && o.dispatched_at && !optimistic[o.id] ? 'bg-[#dcfce7] text-[#15803d]' : STATUS_STYLE[(optimistic[o.id] as OrderStatus | undefined) ?? o.status]}`}
                      >
                        <option value={o.status}>● {o.status === 'cancelled' && isPickupCancelled(o.courier_status) ? 'Pickup cancelled' : o.status === 'shipped' && o.dispatched_at ? 'Shipped done' : STATUS_LABEL[o.status]}</option>
                        {o.status === 'shipped' && (o.dispatched_at ? <option value="shipped_back">{STATUS_LABEL.shipped}</option> : <option value="shipped_done">Shipped done</option>)}
                        {next.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
                      </select>
                    )}
                  </td>
                  <td className="max-w-[150px] px-3 py-4">
                    {o.courier && o.courier_consignment_id ? (
                      <div className="space-y-0.5">
                        <p className="font-semibold">{COURIER_LABEL[o.courier]}</p>
                        <p className="flex items-center gap-1" title="Consignment ID">
                          <span className="select-all font-mono text-[11px] text-muted">#{o.courier_consignment_id}</span>
                          <CopyId id={o.courier_consignment_id} />
                        </p>
                        {o.courier_tracking_code && <p className="font-mono text-[11px] text-muted" title="Tracking code">{o.courier_tracking_code}</p>}
                        {o.courier_status && <p className="text-[11px] font-semibold text-[#0369a1]">{courierStatusLabel(o.courier_status)}</p>}
                        {perms.courier && o.status === 'shipped' && (
                          <button type="button" className="flex items-center gap-1 text-[11px] text-brand hover:underline" disabled={busy} onClick={() => run(() => refreshCourierStatus(o.id))}>
                            <Icon name="refresh" size={12} /> Check now
                          </button>
                        )}
                      </div>
                    ) : perms.courier && !o.deleted_at && o.status === 'processing' ? (
                      <div className="space-y-1">
                        <button type="button" className="btn btn-outline btn-sm min-h-8 whitespace-nowrap px-2.5 text-[11.5px]" onClick={() => setSending(o)}>
                          <Icon name="send" size={13} /> Send
                        </button>
                        {o.courier_error && <p className="line-clamp-3 text-[10.5px] text-bad" title={o.courier_error}>{o.courier_error}</p>}
                      </div>
                    ) : (
                      <span className="text-muted">—</span>
                    )}
                  </td>
                  <td className="max-w-[180px] px-3 py-4">
                    {o.last_note && (
                      <button type="button" onClick={() => setNoteView(o)} title="Click to read the whole note"
                        className="mb-1 line-clamp-2 w-full rounded-md text-left text-[11.5px] text-ink transition hover:bg-tint/60">
                        {o.last_note}
                      </button>
                    )}
                    <div className="flex gap-3 whitespace-nowrap text-[11.5px]">
                      <button type="button" className="flex items-center gap-1 text-brand hover:underline" onClick={() => setNotesFor(o)}><Icon name="note" size={13} /> Add note</button>
                      <button type="button" className="flex items-center gap-1 text-muted hover:text-ink hover:underline" onClick={() => setNotesFor(o)}><Icon name="clock" size={13} /> Logs</button>
                    </div>
                  </td>
                  <td className="px-3 py-4">
                    <label className="sr-only" htmlFor={`emp-${o.id}`}>Employee for {o.public_ref}</label>
                    <select
                      id={`emp-${o.id}`}
                      value={o.assigned_to ?? ''}
                      disabled={busy || !!o.deleted_at}
                      onChange={(e) => run(() => assignOrder(o.id, e.target.value || null))}
                      className={`max-w-[130px] cursor-pointer rounded-full border border-line py-1 pl-2.5 pr-6 text-[11.5px] font-medium outline-none focus:border-brand ${o.assigned_to ? 'bg-white text-ink' : 'bg-soft text-muted'}`}
                    >
                      <option value="">Unassigned</option>
                      {staff.map((s) => <option key={s.user_id} value={s.user_id}>{s.full_name}</option>)}
                      {o.assigned_to && !staffName.has(o.assigned_to) && <option value={o.assigned_to}>Former staff</option>}
                    </select>
                  </td>
                  <td className="px-3 py-4">
                    <div className="flex justify-end gap-1">
                      {o.deleted_at ? (
                        <button type="button" title="Restore" aria-label={`Restore ${o.public_ref}`} disabled={!perms.del} className="grid disabled:opacity-30 h-8 w-8 place-items-center rounded-lg border border-line text-ok hover:bg-[#dcfce7]" onClick={() => run(() => restoreOrder(o.id))}>
                          <Icon name="restore" size={16} />
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            disabled={!can('fake') || busy}
                            title={armed === `fake:${o.id}` ? 'Click again to mark as fake' : 'Mark as fake'}
                            aria-label={`Mark ${o.public_ref} as fake`}
                            onClick={() => arm(`fake:${o.id}`, () => run(() => quickStatus(o.id, 'fake')))}
                            className={`grid h-8 w-8 place-items-center rounded-lg border disabled:opacity-30 ${armed === `fake:${o.id}` ? 'border-bad bg-bad text-white' : 'border-line text-bad hover:bg-[#fee2e2]'}`}
                          >
                            <Icon name="ban" size={16} />
                          </button>
                          {perms.edit && <DuplicateOrderButton id={o.id} publicRef={o.public_ref} icon />}
                          <button type="button" title="Edit" aria-label={`Edit ${o.public_ref}`} disabled={busy} onClick={() => setEditing(o)} className="grid h-8 w-8 place-items-center rounded-lg border border-line text-[#4338ca] hover:bg-[#eef2ff]">
                            <Icon name="pencil" size={16} />
                          </button>
                          <button
                            type="button"
                            disabled={!can('hold') || busy}
                            title="Put on hold"
                            aria-label={`Put ${o.public_ref} on hold`}
                            onClick={() => run(() => quickStatus(o.id, 'hold'))}
                            className="grid h-8 w-8 place-items-center rounded-lg border border-line text-warn hover:bg-[#fef3c7] disabled:opacity-30"
                          >
                            <Icon name="pause" size={16} />
                          </button>
                          <button
                            type="button"
                            disabled={!perms.del || busy}
                            title={armed === `delete:${o.id}` ? 'Click again to delete' : 'Delete'}
                            aria-label={`Delete ${o.public_ref}`}
                            onClick={() => arm(`delete:${o.id}`, () => run(() => deleteOrder(o.id)))}
                            className={`grid h-8 w-8 place-items-center rounded-lg border disabled:opacity-30 ${armed === `delete:${o.id}` ? 'border-bad bg-bad text-white' : 'border-line text-bad hover:bg-[#fee2e2]'}`}
                          >
                            <Icon name="trash" size={16} />
                          </button>
                        </>
                      )}
                    </div>
                    {armed?.endsWith(o.id) && <p className="mt-1 text-right text-[10.5px] text-bad">Click again to confirm</p>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>


      {editing && <OrderEditDialog order={editing} onClose={closeEdit} onSaved={(r) => { flash(r); setEditing(null); router.refresh(); }} />}
      {sending && couriers && <SendCourierDialog order={sending} couriers={couriers} onClose={closeSend} onDone={(r) => { flash(r); setSending(null); router.refresh(); }} />}
      {waSend && <WhatsAppSendDialog {...waSend} onClose={() => setWaSend(null)} />}
      {payView && <PaymentDetailsDialog orderId={payView} canEdit={perms.edit} onClose={() => setPayView(null)} onChanged={() => router.refresh()} />}
      {noteView && <NoteDialog order={noteView} onClose={() => setNoteView(null)} onAll={() => { setNotesFor(noteView); setNoteView(null); }} />}
      {notesFor && <NotesPanel order={notesFor} onClose={() => setNotesFor(null)} onSaved={(r) => { flash(r); router.refresh(); }} />}
    </>
  );
}

function NotesPanel({ order, onClose, onSaved }: { order: OrderRow; onClose: () => void; onSaved: (r: ActionState) => void }) {
  const [logs, setLogs] = useState<OrderLog[] | null>(null);
  const [text, setText] = useState('');
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const load = () => getOrderLogs(order.id).then((r) => setLogs(r.logs));
  useEffect(() => {
    void load();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order.id]);

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-night/40" onClick={onClose}>
      <aside role="dialog" aria-modal="true" aria-labelledby="notes-title" className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <header className="flex items-center justify-between border-b border-line px-5 py-4">
          <div>
            <h2 id="notes-title" className="font-bold">Notes &amp; logs</h2>
            <p className="font-mono text-[12px] text-muted">{order.public_ref} · {order.customer_name}</p>
          </div>
          <button type="button" className="grid h-9 w-9 place-items-center rounded-lg hover:bg-soft" onClick={onClose} aria-label="Close"><Icon name="x" size={18} /></button>
        </header>
        <form
          className="space-y-2 border-b border-line p-5"
          onSubmit={(e) => {
            e.preventDefault();
            setError(null);
            startTransition(async () => {
              const r = await addNote(order.id, text);
              if (!r.ok) return setError(r.message ?? 'Could not save the note.');
              setText('');
              onSaved(r);
              await load();
            });
          }}
        >
          <label htmlFor="note-text" className="label">Add a note</label>
          <textarea id="note-text" className="input min-h-20" maxLength={1000} placeholder="e.g. Customer asked to deliver after 5 pm" value={text} onChange={(e) => setText(e.target.value)} />
          {error && <p className="error">{error}</p>}
          <button className="btn btn-primary btn-sm" disabled={pending || !text.trim()}>{pending ? 'Saving…' : 'Save note'}</button>
        </form>
        <ol className="flex-1 space-y-4 overflow-y-auto p-5">
          {logs === null && <li className="text-[13px] text-muted">Loading…</li>}
          {logs?.length === 0 && <li className="text-[13px] text-muted">Nothing yet.</li>}
          {logs?.map((l, i) => (
            <li key={i} className="flex gap-3 text-[13px]">
              <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${l.kind === 'note' ? 'bg-brand' : l.kind === 'status' ? 'bg-[#0369a1]' : 'bg-muted'}`} aria-hidden="true" />
              <div>
                <p className={l.kind === 'note' ? 'text-ink' : 'text-ink/80'}>{l.text}</p>
                <p className="text-[11px] text-muted">{formatDateTime(l.at)}{l.by ? ` · ${l.by}` : ''}{l.kind === 'note' ? ' · note' : ''}</p>
              </div>
            </li>
          ))}
        </ol>
      </aside>
    </div>
  );
}

/** The order's latest note in full, in a small pop-up; closes on Esc, the backdrop or Close. */
export function NoteDialog({ order, onClose, onAll }: { order: OrderRow; onClose: () => void; onAll: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-night/45 p-4 backdrop-blur-[2px]" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-labelledby="note-title" className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3.5">
          <h2 id="note-title" className="flex items-center gap-2 font-semibold">
            <Icon name="note" size={16} className="text-brand" /> Note · <span className="font-mono">{order.public_ref}</span>
          </h2>
          <button type="button" onClick={onClose} aria-label="Close" className="grid h-8 w-8 place-items-center rounded-lg text-muted hover:bg-soft hover:text-ink">
            <Icon name="x" size={16} />
          </button>
        </div>
        <p className="max-h-[60vh] overflow-y-auto whitespace-pre-line break-words px-5 py-4 text-[14px] leading-relaxed text-ink">{order.last_note}</p>
        <div className="flex justify-end gap-2 border-t border-line bg-soft/50 px-5 py-3">
          <button type="button" onClick={onAll} className="btn btn-sm border border-line bg-white">All notes &amp; logs</button>
          <button type="button" onClick={onClose} className="btn btn-primary btn-sm">Close</button>
        </div>
      </div>
    </div>
  );
}
