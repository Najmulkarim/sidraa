'use client';

import { useActionState, useEffect, useState, useTransition } from 'react';
import { deleteExpense, reapplyCosts, saveExpense } from '@/actions/accounting';
import { CATEGORY_KEYS, EXPENSE_CATEGORIES, PAID_VIA, type ExpenseCategory, type PaidVia } from '@/lib/accounting';
import { formatTaka } from '@/lib/format';
import type { ActionState } from '@/lib/types';
import { Icon, type IconName } from '../icons';
import { notify } from './Toaster';

export type Expense = { id: string; spent_on: string; category: ExpenseCategory; amount: number | string; paid_via: PaidVia; reference: string | null; note: string | null };

const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const blank = (today: string) => ({ id: '', spentOn: today, category: 'advertising' as ExpenseCategory, amount: '', paidVia: 'cash' as PaidVia, reference: '', note: '' });

/** A colour and icon per category, so the list reads at a glance. */
const LOOK: Record<ExpenseCategory, { colour: string; icon: IconName }> = {
  advertising: { colour: '#e30363', icon: 'sparkle' },
  salary: { colour: '#7c3aed', icon: 'users' },
  rent: { colour: '#d97706', icon: 'home' },
  utilities: { colour: '#0891b2', icon: 'bolt' },
  courier: { colour: '#2563eb', icon: 'truck' },
  packaging: { colour: '#ea580c', icon: 'box' },
  transport: { colour: '#16a34a', icon: 'send' },
  software: { colour: '#4f46e5', icon: 'settings' },
  other: { colour: '#64748b', icon: 'tag' },
};

function CategoryBadge({ c }: { c: ExpenseCategory }) {
  const look = LOOK[c] ?? LOOK.other;
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-[12px] font-semibold" style={{ background: `${look.colour}14`, color: look.colour }}>
      <Icon name={look.icon} size={12} /> {EXPENSE_CATEGORIES[c]?.label ?? c}
    </span>
  );
}

/** Add / edit / delete expenses; the list shows the chosen period. */
export function ExpenseManager({ expenses, today }: { expenses: Expense[]; today: string }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(saveExpense, { ok: false });
  const [f, setF] = useState(blank(today));
  const [busy, start] = useTransition();
  const set = (patch: Partial<typeof f>) => setF((cur) => ({ ...cur, ...patch }));

  useEffect(() => {
    if (!state.message) return;
    notify(state.ok, state.message);
    if (state.ok) setF((cur) => ({ ...blank(today), spentOn: cur.spentOn, category: cur.category, paidVia: cur.paidVia }));
  }, [state, today]);

  function edit(e: Expense) {
    setF({ id: e.id, spentOn: e.spent_on, category: e.category, amount: String(Number(e.amount)), paidVia: e.paid_via, reference: e.reference ?? '', note: e.note ?? '' });
    document.getElementById('expense-form')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function remove(e: Expense) {
    if (!window.confirm(`Delete this ${EXPENSE_CATEGORIES[e.category].label.toLowerCase()} expense of ${formatTaka(e.amount)}?`)) return;
    start(async () => {
      const r = await deleteExpense(e.id);
      notify(r.ok, r.message);
    });
  }

  const total = expenses.reduce((sum, e) => sum + Number(e.amount || 0), 0);
  const byCat = CATEGORY_KEYS.map((k) => ({ k, sum: expenses.filter((e) => e.category === k).reduce((sum, e) => sum + Number(e.amount || 0), 0) }))
    .filter((x) => x.sum > 0).sort((a, b) => b.sum - a.sum);
  const look = LOOK[f.category];

  return (
    <div className="space-y-4">
      <form id="expense-form" action={action} className="card relative scroll-mt-24 overflow-hidden">
        <span className="absolute inset-y-0 left-0 w-1 bg-brand" aria-hidden />
        <div className="flex items-center justify-between gap-2 border-b border-line bg-[linear-gradient(90deg,var(--tint),transparent)] px-4 py-2.5 sm:px-5">
          <h3 className="flex items-center gap-2 text-[14px] font-semibold">
            <span className="grid h-7 w-7 place-items-center rounded-lg bg-[color-mix(in_oklab,var(--brand)_12%,white)] text-brand ring-1 ring-brand/15"><Icon name={f.id ? 'pencil' : 'plus'} size={14} /></span>
            {f.id ? 'Edit expense' : 'Add an expense'}
          </h3>
          {f.id && <button type="button" onClick={() => setF(blank(today))} className="text-[13px] text-muted underline">Cancel editing</button>}
        </div>
        <div className="space-y-3 p-4 sm:p-5">
          <input type="hidden" name="id" value={f.id} />
          <input type="hidden" name="category" value={f.category} />
          <div>
            <p className="label mb-1.5">Category</p>
            <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Category">
              {CATEGORY_KEYS.map((k) => {
                const on = f.category === k;
                return (
                  <button key={k} type="button" role="radio" aria-checked={on} onClick={() => set({ category: k })}
                    className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12.5px] font-semibold transition"
                    style={on ? { background: LOOK[k].colour, borderColor: LOOK[k].colour, color: '#fff' } : { borderColor: `${LOOK[k].colour}40`, color: LOOK[k].colour, background: `${LOOK[k].colour}0d` }}>
                    <Icon name={LOOK[k].icon} size={13} /> {EXPENSE_CATEGORIES[k].label}
                  </button>
                );
              })}
            </div>
            <p className="mt-2 flex items-start gap-1.5 rounded-lg px-2.5 py-1.5 text-[12px]" style={{ background: `${look.colour}0f`, color: look.colour }}>
              <Icon name={look.icon} size={13} className="mt-px shrink-0" />
              <span><b>{EXPENSE_CATEGORIES[f.category].hint}.</b><span className="text-muted">{f.category === 'other' ? '' : ' Do not enter stock you buy for selling here — that is counted from each product’s cost price when it sells.'}</span></span>
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="field"><label className="label" htmlFor="ex-date">Date</label><input id="ex-date" name="spentOn" type="date" required max={today} value={f.spentOn} onChange={(e) => set({ spentOn: e.target.value })} className="input" /></div>
            <div className="field">
              <label className="label" htmlFor="ex-amount">Amount</label>
              <div className="relative">
                <span className="pointer-events-none absolute inset-y-0 left-3 grid place-items-center text-[15px] font-bold text-brand">৳</span>
                <input id="ex-amount" name="amount" inputMode="decimal" required value={f.amount} onChange={(e) => set({ amount: e.target.value.replace(/[^\d.]/g, '') })} placeholder="0" className="input pl-8 font-semibold" />
              </div>
            </div>
            <div className="field">
              <label className="label" htmlFor="ex-via">Paid via</label>
              <select id="ex-via" name="paidVia" value={f.paidVia} onChange={(e) => set({ paidVia: e.target.value as PaidVia })} className="input">
                {Object.entries(PAID_VIA).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-[1fr_2fr]">
            <div className="field"><label className="label" htmlFor="ex-ref">Reference (optional)</label><input id="ex-ref" name="reference" maxLength={80} value={f.reference} onChange={(e) => set({ reference: e.target.value })} placeholder="Invoice / TrxID" className="input" /></div>
            <div className="field"><label className="label" htmlFor="ex-note">Note (optional)</label><input id="ex-note" name="note" maxLength={300} value={f.note} onChange={(e) => set({ note: e.target.value })} placeholder={f.category === 'advertising' ? 'e.g. Winter collection campaign' : 'What it was for'} className="input" /></div>
          </div>
          <button disabled={pending} className="btn btn-sm bg-brand text-white shadow-[0_8px_20px_-10px_var(--brand)] hover:bg-brand-ink">
            <Icon name={f.id ? 'check' : 'plus'} size={14} /> {pending ? 'Saving…' : f.id ? 'Save changes' : 'Add expense'}
          </button>
        </div>
      </form>

      <div className="card overflow-hidden">
        {expenses.length === 0 ? (
          <div className="flex flex-col items-center gap-2 p-8 text-center">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-tint text-brand"><Icon name="cash" size={18} /></span>
            <p className="text-[14px] font-medium">No expenses in this period</p>
            <p className="text-[12.5px] text-muted">Add the first one above — ads, salaries, rent or anything else you paid.</p>
          </div>
        ) : (
          <>
            {/* The period's total and how it splits by category. */}
            <div className="space-y-2.5 border-b border-line bg-night px-4 py-3.5 text-white sm:px-5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-white/55">Total expenses</p>
                <p className="text-[1.35rem] font-extrabold">{formatTaka(total)} <span className="text-[12px] font-medium text-white/50">· {expenses.length} entr{expenses.length === 1 ? 'y' : 'ies'}</span></p>
              </div>
              <div className="flex h-2 gap-[2px] overflow-hidden rounded-full bg-white/10" role="img" aria-label="Expenses by category">
                {byCat.map((x) => <span key={x.k} style={{ width: `${(x.sum / total) * 100}%`, background: LOOK[x.k].colour }} title={`${EXPENSE_CATEGORIES[x.k].label}: ${formatTaka(x.sum)}`} />)}
              </div>
              <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-white/80">
                {byCat.map((x) => (
                  <li key={x.k} className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full" style={{ background: LOOK[x.k].colour }} />{EXPENSE_CATEGORIES[x.k].label} <b className="text-white">{formatTaka(x.sum)}</b></li>
                ))}
              </ul>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-[13.5px]">
                <thead className="bg-soft text-left text-[11px] uppercase tracking-wide text-muted">
                  <tr><th className="px-4 py-2">Date</th><th className="px-4 py-2">Category</th><th className="px-4 py-2">Note</th><th className="px-4 py-2">Paid via</th><th className="px-4 py-2 text-right">Amount</th><th className="no-print px-2 py-2" /></tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {expenses.map((e) => (
                    <tr key={e.id} className={f.id === e.id ? 'bg-tint' : 'hover:bg-soft/60'}>
                      <td className="whitespace-nowrap px-4 py-2.5 text-ink/80">{day.format(new Date(`${e.spent_on}T00:00:00Z`))}</td>
                      <td className="px-4 py-2.5"><CategoryBadge c={e.category} /></td>
                      <td className="max-w-72 px-4 py-2.5 text-ink/75">{e.note}{e.reference && <span className="block text-[12px] text-muted">Ref: {e.reference}</span>}</td>
                      <td className="px-4 py-2.5"><span className="rounded-md bg-soft px-1.5 py-0.5 text-[12px] font-medium">{PAID_VIA[e.paid_via] ?? e.paid_via}</span></td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-right font-bold">{formatTaka(e.amount)}</td>
                      <td className="no-print whitespace-nowrap px-2 py-2.5 text-right">
                        <button type="button" onClick={() => edit(e)} className="btn btn-ghost btn-sm px-2" aria-label="Edit expense"><Icon name="pencil" size={14} /></button>
                        <button type="button" disabled={busy} onClick={() => remove(e)} className="btn btn-ghost btn-sm px-2 text-bad" aria-label="Delete expense"><Icon name="trash" size={14} /></button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/** Re-applies today's cost prices to the delivered sales of the period. */
export function ReapplyCosts({ from, to }: { from: string; to: string }) {
  const [busy, start] = useTransition();
  return (
    <button
      type="button"
      disabled={busy}
      onClick={() => {
        if (!window.confirm('Use the current cost prices for every item delivered in this period? Use this after fixing a wrong or missing cost price.')) return;
        start(async () => {
          const r = await reapplyCosts(from, to);
          notify(r.ok, r.message);
        });
      }}
      className="btn btn-outline btn-sm"
    >
      <Icon name="refresh" size={14} /> {busy ? 'Updating…' : 'Recalculate with current cost prices'}
    </button>
  );
}

export function PrintButton() {
  return <button type="button" onClick={() => window.print()} className="no-print btn btn-outline btn-sm"><Icon name="printer" size={14} /> Print / PDF</button>;
}
