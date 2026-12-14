import type { Metadata } from 'next';
import Link from 'next/link';
import { Card, daysBetween, Empty, Kpi, loadOrders, MiniTable } from '@/components/admin/AdvancedReport';
import { DateRangePicker } from '@/components/admin/DateRangePicker';
import { Icon } from '@/components/icons';
import { buildAdReport, type AdExpense } from '@/lib/ad-report';
import { change } from '@/lib/advanced-report';
import { PAID_VIA } from '@/lib/accounting';
import { requirePermission } from '@/lib/auth';
import { addDays, dhakaToday, formatDate, formatTaka, resolveRange } from '@/lib/format';
import type { createClient } from '@/lib/supabase/server';

export const metadata: Metadata = { title: 'Facebook Ad report' };

type Db = Awaited<ReturnType<typeof createClient>>;
const BASE = '/admin/reports/facebook-ads';

async function loadAdSpend(db: Db, from: string, to: string): Promise<AdExpense[]> {
  const { data, error } = await db.from('expenses').select('id, spent_on, amount, paid_via, reference, note')
    .eq('category', 'advertising').gte('spent_on', from).lte('spent_on', to).order('spent_on', { ascending: false }).limit(2000);
  if (error) console.error('[admin] ad report expenses', error);
  return (data ?? []) as AdExpense[];
}

const money = (v: number | null) => (v === null ? '—' : formatTaka(v));
const x = (v: number | null) => (v === null ? '—' : `${v.toFixed(2)}x`);

function Sign({ children }: { children: string }) {
  return <span className="hidden place-self-center text-2xl font-light text-muted lg:block" aria-hidden>{children}</span>;
}

function Step({ label, value, sub, delta, goodDown = false, dot, highlight }: { label: string; value: number; sub?: string; delta?: number | null; goodDown?: boolean; dot?: string; highlight?: 'ok' | 'bad' }) {
  const good = delta === null || delta === undefined || delta === 0 ? null : goodDown ? delta < 0 : delta > 0;
  const box = highlight === 'ok' ? 'border-ok/30 bg-ok/8' : highlight === 'bad' ? 'border-bad/30 bg-bad/8' : 'border-line bg-soft/50';
  return (
    <div className={`rounded-xl border p-3.5 ${box}`}>
      <p className="flex items-center gap-1.5 text-[12px] font-semibold text-muted">
        {dot && <i className="h-2.5 w-2.5 rounded-[3px]" style={{ background: dot }} aria-hidden />}{label}
      </p>
      <p className={`mt-1 font-bold leading-tight ${highlight ? `text-[1.7rem] ${highlight === 'ok' ? 'text-ok' : 'text-bad'}` : 'text-[1.35rem]'}`}>{formatTaka(value)}</p>
      {sub && <p className="mt-0.5 text-[11.5px] text-muted">{sub}</p>}
      {good !== null && delta != null && (
        <p className={`mt-1.5 inline-block rounded-md px-1.5 py-0.5 text-[11px] font-bold ${good ? 'bg-ok/12 text-ok' : 'bg-bad/10 text-bad'}`} title="Change from the period before">
          {delta > 0 ? '▲' : '▼'} {Math.abs(delta)}%
        </p>
      )}
    </div>
  );
}

function Delta({ v }: { v: number | null }) {
  if (v === null || v === 0) return null;
  return <p className={`mt-2 inline-block rounded-md px-1.5 py-0.5 text-[11px] font-bold ${v > 0 ? 'bg-ok/12 text-ok' : 'bg-bad/10 text-bad'}`} title="Change from the period before">{v > 0 ? '▲' : '▼'} {Math.abs(v)}% vs before</p>;
}

/**
 * Ad money (Accounting > Expenses, category Advertising) against the orders
 * placed in the same days, compared with the days just before.
 */
export default async function FacebookAdReportPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const [{ supabase }, sp] = await Promise.all([requirePermission('revenue'), searchParams]);
  const range = resolveRange(sp.range ?? '30d', sp.from, sp.to, new Date(), 3650);
  const days = daysBetween(range.from, range.to);
  const prevTo = addDays(range.from, -1);
  const prevFrom = addDays(range.from, -days.length);

  const [orders, spend, prevOrders, prevSpend] = await Promise.all([
    loadOrders(supabase, range.from, range.to),
    loadAdSpend(supabase, range.from, range.to),
    loadOrders(supabase, prevFrom, prevTo),
    loadAdSpend(supabase, prevFrom, prevTo),
  ]);
  const r = buildAdReport(orders, spend, days);
  const p = buildAdReport(prevOrders, prevSpend, []).summary;
  const s = r.summary;
  const back = `/admin/reports?${new URLSearchParams({ range: range.preset, from: range.from, to: range.to })}`;
  const diff = (now: number | null, before: number | null) => (now === null || before === null ? null : change(now, before));
  const productCost = Math.round((s.sales - s.grossProfit) * 100) / 100;
  const share = (v: number) => (s.sales > 0 ? Math.min(100, Math.round((v / s.sales) * 1000) / 10) : 0);
  const roasTone = s.roas === null || s.breakEvenRoas === null ? '' : s.roas >= s.breakEvenRoas ? 'text-ok' : 'text-bad';

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <Link href={back} className="text-[13px] text-muted hover:text-ink">← Reports</Link>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight"><Icon name="facebook" size={22} /> Facebook Ad report</h1>
          <p className="text-sm text-muted">
            Ad money spent {formatDate(range.from)} – {formatDate(range.to)} against the orders placed in the same days · compared with the {days.length} day{days.length === 1 ? '' : 's'} before.
          </p>
        </div>
        <DateRangePicker basePath={BASE} preset={range.preset} from={range.from} to={range.to} today={dhakaToday()} />
      </header>

      {s.spend === 0 && (
        <p className="rounded-xl bg-warn/10 px-4 py-3 text-sm">
          No ad money is entered for these days. Add each Facebook payment in <Link href="/admin/accounting" className="font-semibold underline">Accounting</Link> → Expenses with the category <b>Advertising</b> (put the campaign name in the note), and it shows here.
        </p>
      )}

      {/* ROAS first: the number that says whether the ads pay. */}
      <section className="card overflow-hidden">
        <div className="grid gap-px bg-line md:grid-cols-3">
          <div className="bg-card p-5">
            <p className="text-[12.5px] font-bold uppercase tracking-wide text-muted">ROAS · delivered</p>
            <p className={`mt-1 text-[2.6rem] font-extrabold leading-none ${roasTone}`}>{x(s.roas)}</p>
            <p className="mt-2 text-[13px] text-muted">{formatTaka(s.sales)} delivered sales ÷ {formatTaka(s.spend)} ad spend</p>
            <Delta v={diff(s.roas, p.roas)} />
          </div>
          <div className="bg-card p-5">
            <p className="text-[12.5px] font-bold uppercase tracking-wide text-muted">ROAS · all orders placed</p>
            <p className="mt-1 text-[2.6rem] font-extrabold leading-none">{x(s.roasOrdered)}</p>
            <p className="mt-2 text-[13px] text-muted">{formatTaka(s.orderValue)} ordered ÷ {formatTaka(s.spend)} · like Facebook counts it, before cancels and returns</p>
            <Delta v={diff(s.roasOrdered, p.roasOrdered)} />
          </div>
          <div className="bg-card p-5">
            <p className="text-[12.5px] font-bold uppercase tracking-wide text-muted">Break-even ROAS</p>
            <p className="mt-1 text-[2.6rem] font-extrabold leading-none text-muted">{x(s.breakEvenRoas)}</p>
            <p className="mt-2 text-[13px] text-muted">
              {s.breakEvenRoas === null ? 'Shows once orders are delivered.' : `Below ${x(s.breakEvenRoas)} the ads cost more than the products earn (gross profit).`}
            </p>
            {s.roas !== null && s.breakEvenRoas !== null && (
              <p className={`mt-2 inline-block rounded-md px-2 py-0.5 text-[12px] font-bold ${s.roas >= s.breakEvenRoas ? 'bg-ok/12 text-ok' : 'bg-bad/10 text-bad'}`}>
                {s.roas >= s.breakEvenRoas ? 'Ads are paying' : 'Ads are losing money'}
              </p>
            )}
          </div>
        </div>
      </section>

      {/* The totals as a money flow: sales, minus product cost, minus ads, what is left. */}
      <section className="card overflow-hidden">
        <div className="flex items-center gap-3 border-b border-line px-5 py-3.5">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-tint text-brand"><Icon name="cash" size={16} /></span>
          <div>
            <h2 className="font-semibold leading-tight">Where the money went</h2>
            <p className="text-[12px] text-muted">Delivered sales, minus what the products cost, minus the ads = what the shop kept.</p>
          </div>
        </div>
        <div className="space-y-5 p-5">
          <div className="grid items-stretch gap-2 sm:grid-cols-2 lg:grid-cols-[1fr_auto_1fr_auto_1fr_auto_1fr_auto_1.2fr]">
            <Step label="Delivered sales" value={s.sales} delta={change(s.sales, p.sales)} sub={`${formatTaka(s.orderValue)} ordered in all`} />
            <Sign>−</Sign>
            <Step label="Product cost" value={productCost} dot="#94a3b8" sub={s.missingCostUnits ? `${s.missingCostUnits} pcs have no cost price` : 'buying price of what was delivered'} />
            <Sign>=</Sign>
            <Step label="Gross profit" value={s.grossProfit} delta={change(s.grossProfit, p.grossProfit)} sub={s.sales ? `${Math.round((s.grossProfit / s.sales) * 100)}% of sales` : ''} />
            <Sign>−</Sign>
            <Step label="Ad spend" value={s.spend} dot="#1877f2" delta={change(s.spend, p.spend)} goodDown sub={`${r.expenses.length} payment${r.expenses.length === 1 ? '' : 's'} · ${formatTaka(Math.round(s.spend / Math.max(1, days.length)))}/day`} />
            <Sign>=</Sign>
            <Step label="Profit after ads" value={s.profitAfterAds} dot={s.profitAfterAds >= 0 ? '#16a34a' : '#e11d48'} delta={change(s.profitAfterAds, p.profitAfterAds)} highlight={s.profitAfterAds >= 0 ? 'ok' : 'bad'}
              sub={s.sales ? `${Math.round((s.profitAfterAds / s.sales) * 100)}% of sales kept` : ''} />
          </div>

          {s.sales > 0 && (
            <div>
              <div className="flex h-4 overflow-hidden rounded-full bg-soft" role="img"
                aria-label={`Of delivered sales: product cost ${share(productCost)}%, ads ${share(s.spend)}%, profit ${share(Math.max(0, s.profitAfterAds))}%`}>
                <span style={{ width: `${share(productCost)}%`, background: '#94a3b8' }} />
                <span style={{ width: `${Math.min(share(s.spend), 100 - share(productCost))}%`, background: '#1877f2' }} />
                <span style={{ width: `${share(Math.max(0, s.profitAfterAds))}%`, background: '#16a34a' }} />
              </div>
              <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[12.5px] text-ink/80">
                <li className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-[3px] bg-[#94a3b8]" /> Product cost <b>{share(productCost)}%</b></li>
                <li className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-[3px] bg-[#1877f2]" /> Ads <b>{s.adShare ?? 0}%</b></li>
                <li className="inline-flex items-center gap-1.5"><i className={`h-2.5 w-2.5 rounded-[3px] ${s.profitAfterAds >= 0 ? 'bg-ok' : 'bg-bad'}`} /> {s.profitAfterAds >= 0 ? 'Kept' : 'Lost'} <b>{share(Math.abs(s.profitAfterAds))}%</b></li>
                <li className="text-muted">of every ৳100 delivered</li>
              </ul>
            </div>
          )}
        </div>
      </section>

      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi icon="cart" label="Orders" value={String(s.orders)} delta={change(s.orders, p.orders)}
          sub={`${s.delivered} delivered${s.active ? ` · ${s.active} on the way` : ''}`} />
        <Kpi icon="tag" label="Cost per order" value={money(s.costPerOrder)} delta={diff(s.costPerOrder, p.costPerOrder)} goodDown sub="ad spend ÷ orders placed" />
        <Kpi icon="check" label="Cost per delivered order" value={money(s.costPerDelivered)} delta={diff(s.costPerDelivered, p.costPerDelivered)} goodDown sub="ad spend ÷ orders delivered" />
        <Kpi icon="facebook" label="Ad spend per day" value={formatTaka(Math.round(s.spend / Math.max(1, days.length)))} sub={`${formatTaka(s.spend)} over ${days.length} day${days.length === 1 ? '' : 's'}`} />
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Day by day" icon="calendar" note="Ad money that day and the orders placed that day. ROAS here = ordered ÷ ad spend.">
          {days.length ? (
            <div className="max-h-[420px] overflow-y-auto">
              <MiniTable head={['Day', 'Ad spend', 'Orders', 'Ordered', 'ROAS', 'Per order']}
                rows={[...r.daily].reverse().map((d) => [formatDate(d.day), d.spend ? formatTaka(d.spend) : '—', String(d.orders), formatTaka(d.value), x(d.roas), money(d.costPerOrder)])} />
            </div>
          ) : <Empty />}
        </Card>
        <div className="space-y-6">
          <Card title="Ad payments" icon="cash" note="From Accounting → Expenses, category Advertising.">
            {r.expenses.length ? (
              <div className="max-h-[260px] overflow-y-auto">
                <MiniTable head={['Note', 'Date', 'Paid via', 'Amount']}
                  rows={r.expenses.map((e) => [e.note || e.reference || 'Advertising', formatDate(e.spent_on), PAID_VIA[e.paid_via as keyof typeof PAID_VIA] ?? e.paid_via, formatTaka(Number(e.amount))])} />
              </div>
            ) : <Empty text="No ad payments in these days." />}
          </Card>
          <Card title="Where orders came from" icon="external">
            <MiniTable head={['Source', 'Orders', 'Value', 'Delivered']}
              rows={r.sources.map((x) => [{ website: 'Website (shop)', landing: 'Landing pages', manual: 'Manual (Messenger, phone…)' }[x.key as 'website' | 'landing' | 'manual'], String(x.orders), formatTaka(x.value), String(x.delivered)])} />
          </Card>
        </div>
      </div>

      <p className="text-[12px] text-muted">
        The shop cannot tell which ad brought which order, so every order placed in these days is counted. Orders still on the way are not delivered yet, so cost per delivered order and profit get better as they arrive.
      </p>
    </div>
  );
}
