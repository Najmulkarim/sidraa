'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requirePermission } from '@/lib/auth';
import { SITE_URL } from '@/lib/env';
import { normalizeBdPhone } from '@/lib/phone';
import { bkashCreate, BkashError } from '@/lib/payments/bkash';
import { readPaymentSettings } from '@/lib/payments/settings';
import { createAdminClient } from '@/lib/supabase/admin';
import { slipUrl } from '@/lib/payment-slip';
import type { ActionState } from '@/lib/types';
import { fieldErrors, formToObject } from '@/lib/validation';

/** Secret boxes: empty keeps the saved value, the "Remove" tick clears it. */
const secret = (fd: FormData, name: string, value: string | undefined, saved: string | null) => (fd.get(`clear_${name}`) === 'on' ? null : value?.trim() || saved);
const on = z.preprocess((v) => v === 'on' || v === 'true', z.boolean());
const opt = (max: number) => z.preprocess((v) => (typeof v === 'string' && v.trim() ? v.trim() : undefined), z.string().max(max).optional());
const walletNumber = z.preprocess(
  (v) => (typeof v === 'string' && v.trim() ? v.trim() : undefined),
  z.string().refine((v) => normalizeBdPhone(v) !== null, 'Enter a valid number, e.g. 01712345678').transform((v) => normalizeBdPhone(v) as string).optional(),
);
const pct = z.preprocess((v) => (typeof v === 'string' && v.trim() ? Number(v) : 0), z.number({ error: 'Enter a number from 0 to 100' }).min(0, 'Enter a number from 0 to 100').max(100, 'Enter a number from 0 to 100'));
const kind = z.enum(['personal', 'agent', 'merchant']);

const schema = z.object({
  codEnabled: on,
  bkashManual: on, bkashNumber: walletNumber, bkashNumberType: kind,
  nagadManual: on, nagadNumber: walletNumber, nagadNumberType: kind,
  bkashMerchant: on, bkashSandbox: on, bkashAppKey: opt(300), bkashAppSecret: opt(300), bkashUsername: opt(300), bkashPassword: opt(300),
  nagadMerchant: on, nagadSandbox: on, nagadMerchantId: opt(100), nagadPublicKey: opt(4000), nagadPrivateKey: opt(4000),
  bkashCashbackPct: pct, nagadCashbackPct: pct,
}).superRefine((p, ctx) => {
  if (p.bkashManual && !p.bkashNumber) ctx.addIssue({ code: 'custom', path: ['bkashNumber'], message: 'Add the bKash number customers send money to' });
  if (p.nagadManual && !p.nagadNumber) ctx.addIssue({ code: 'custom', path: ['nagadNumber'], message: 'Add the Nagad number customers send money to' });
});

export async function savePaymentSettings(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requirePermission('store_settings');
  const parsed = schema.safeParse(formToObject(formData));
  if (!parsed.success) return { ok: false, message: 'Please fix the highlighted fields.', fieldErrors: fieldErrors(parsed.error) };
  const p = parsed.data;
  const saved = await readPaymentSettings();
  const row = {
    cod_enabled: p.codEnabled,
    bkash_manual: p.bkashManual, bkash_number: p.bkashNumber ?? null, bkash_number_type: p.bkashNumberType,
    nagad_manual: p.nagadManual, nagad_number: p.nagadNumber ?? null, nagad_number_type: p.nagadNumberType,
    bkash_merchant: p.bkashMerchant, bkash_sandbox: p.bkashSandbox,
    bkash_app_key: secret(formData, 'bkashAppKey', p.bkashAppKey, saved.bkash_app_key),
    bkash_app_secret: secret(formData, 'bkashAppSecret', p.bkashAppSecret, saved.bkash_app_secret),
    bkash_username: p.bkashUsername ?? null,
    bkash_password: secret(formData, 'bkashPassword', p.bkashPassword, saved.bkash_password),
    nagad_merchant: p.nagadMerchant, nagad_sandbox: p.nagadSandbox,
    nagad_merchant_id: p.nagadMerchantId ?? null,
    nagad_public_key: secret(formData, 'nagadPublicKey', p.nagadPublicKey, saved.nagad_public_key),
    nagad_private_key: secret(formData, 'nagadPrivateKey', p.nagadPrivateKey, saved.nagad_private_key),
    bkash_cashback_pct: Math.round(p.bkashCashbackPct * 100) / 100,
    nagad_cashback_pct: Math.round(p.nagadCashbackPct * 100) / 100,
  };
  if (!row.cod_enabled && !(row.bkash_manual || row.nagad_manual || row.bkash_merchant)) {
    return { ok: false, message: 'Keep at least one way to pay switched on (cash on delivery, bKash or Nagad).' };
  }
  const { error } = await createAdminClient().from('payment_settings').update(row).eq('id', 1);
  if (error) {
    console.error('[admin] payment settings', error);
    return { ok: false, message: 'Could not save. Run the latest database update (0021) in Supabase, then try again.' };
  }
  // bKash/Nagad-paid orders from before a cashback % was set get it now.
  let caught = 0;
  if (row.bkash_cashback_pct > 0 || row.nagad_cashback_pct > 0) {
    const { data: n, error: e2 } = await createAdminClient().rpc('apply_bkash_cashback');
    if (e2) console.error('[admin] wallet cashback', e2);
    else caught = Number(n ?? 0);
  }
  revalidatePath('/admin/settings');
  revalidatePath('/admin/accounting');
  revalidatePath('/checkout');
  return { ok: true, message: `Payment settings saved. Checkout shows them now.${caught ? ` Cashback added to ${caught} paid order${caught === 1 ? '' : 's'}.` : ''}` };
}

/** "Test bKash": logs in and opens a ৳1 payment (never charged — nobody completes it). */
export async function testBkash(): Promise<ActionState> {
  await requirePermission('store_settings');
  try {
    await bkashCreate(await readPaymentSettings(), { amount: 1, invoice: `TEST${Date.now()}`, payer: '01700000000', callbackURL: `${SITE_URL}/api/pay/bkash/callback` });
    return { ok: true, message: 'bKash connected — the credentials work.' };
  } catch (e) {
    return { ok: false, message: e instanceof BkashError ? e.message : 'Could not reach bKash.' };
  }
}

/** Staff check a manual bKash/Nagad payment: received (order counts as paid) or not received. */
export async function verifyPayment(orderId: string, received: boolean): Promise<ActionState> {
  const { user } = await requirePermission('orders_edit');
  if (!z.uuid().safeParse(orderId).success) return { ok: false, message: 'Invalid order.' };
  const admin = createAdminClient();
  const { data: o } = await admin.from('orders').select('id, total, payment_method, payment_trx_id, payment_status').eq('id', orderId).maybeSingle<{ id: string; total: number | string; payment_method: string; payment_trx_id: string | null; payment_status: string }>();
  if (!o || o.payment_method === 'cod') return { ok: false, message: 'This order has no online payment.' };
  const { data: after, error } = await admin
    .from('orders')
    .update(received ? { payment_status: 'paid', paid_amount: Number(o.total) } : { payment_status: 'failed', paid_amount: 0 })
    .eq('id', o.id)
    .select('bkash_cashback')
    .maybeSingle<{ bkash_cashback: number | string | null }>();
  if (error) return { ok: false, message: 'Could not update the payment.' };
  const wallet = o.payment_method === 'bkash' ? 'bKash' : 'Nagad';
  // The database works out the bKash/Nagad cashback when the payment is marked paid (Settings → Payments).
  const cashback = Number(after?.bkash_cashback ?? 0);
  const cashbackNote = received && cashback > 0 ? ` Cashback to the customer: ৳${cashback.toLocaleString('en-IN')} (${cashbackPct(cashback, Number(o.total))}% of ৳${Number(o.total).toLocaleString('en-IN')}), counted as a cost in Accounting.` : '';
  await admin.from('order_notes').insert({
    order_id: o.id, kind: 'system', created_by: user.id,
    body: received ? `${wallet} payment checked and received (TrxID ${o.payment_trx_id ?? '—'}).${cashbackNote}` : `${wallet} payment NOT received (TrxID ${o.payment_trx_id ?? '—'}). Collect cash on delivery.`,
  });
  revalidatePath('/admin/orders');
  revalidatePath(`/admin/orders/${o.id}`);
  revalidatePath('/admin/accounting');
  return { ok: true, message: received ? `Marked as paid.${cashback > 0 ? ` Cashback ৳${cashback.toLocaleString('en-IN')} goes to Accounting.` : ''}` : 'Marked as not received — collect cash on delivery.' };
}

export type PaymentDetails = {
  publicRef: string;
  customerName: string;
  customerPhone: string;
  total: number;
  paid: number;
  method: string;
  mode: string | null;
  status: string;
  sender: string | null;
  trxId: string | null;
  /** A link to the customer's payment screenshot that works for 10 minutes. */
  proofUrl: string | null;
  /** bKash / Nagad cashback kept on this order (Taka), or null. */
  cashback: number | null;
};

/** The cashback as a % of what was paid, e.g. 10 or 7.5. */
function cashbackPct(cashback: number, paid: number) {
  return paid > 0 ? Math.round((cashback / paid) * 1000) / 10 : 0;
}

/** Orders list: what the customer sent for an online payment, for the payment popup. */
export async function getPaymentDetails(orderId: string): Promise<{ ok: true; details: PaymentDetails } | { ok: false; message: string }> {
  await requirePermission('orders');
  if (!z.uuid().safeParse(orderId).success) return { ok: false, message: 'Invalid order.' };
  const { data: o } = await createAdminClient()
    .from('orders')
    .select('public_ref, customer_name, customer_phone, total, paid_amount, payment_method, payment_mode, payment_status, payment_sender, payment_trx_id, payment_proof_path, bkash_cashback')
    .eq('id', orderId)
    .maybeSingle<{ public_ref: string; customer_name: string; customer_phone: string; total: number | string; paid_amount: number | string | null; payment_method: string; payment_mode: string | null; payment_status: string; payment_sender: string | null; payment_trx_id: string | null; payment_proof_path: string | null; bkash_cashback: number | string | null }>();
  if (!o) return { ok: false, message: 'Order not found.' };
  return {
    ok: true,
    details: {
      publicRef: o.public_ref,
      customerName: o.customer_name,
      customerPhone: o.customer_phone,
      total: Number(o.total),
      paid: Number(o.paid_amount ?? 0),
      method: o.payment_method,
      mode: o.payment_mode,
      status: o.payment_status,
      sender: o.payment_sender,
      trxId: o.payment_trx_id,
      proofUrl: (await slipUrl(o.payment_proof_path)) ?? null,
      cashback: o.bkash_cashback === null ? null : Number(o.bkash_cashback),
    },
  };
}
