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

      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi icon="facebook" label="Ad spend" value={formatTaka(s.spend)} delta={change(s.spend, p.spend)} goodDown sub={`${r.expenses.length} payment${r.expenses.length === 1 ? '' : 's'}`} />
        <Kpi icon="cart" label="Cost per order" value={money(s.costPerOrder)} delta={diff(s.costPerOrder, p.costPerOrder)} goodDown sub={`${s.orders} orders placed`} />
        <Kpi icon="check" label="Cost per delivered order" value={money(s.costPerDelivered)} delta={diff(s.costPerDelivered, p.costPerDelivered)} goodDown
          sub={`${s.delivered} delivered${s.active ? ` · ${s.active} still on the way` : ''}`} />
        <Kpi icon="chart" label="Sales per ৳1 of ads" value={s.roas === null ? '—' : `৳${s.roas}`} delta={diff(s.roas, p.roas)}
          sub={`${formatTaka(s.sales)} delivered sales`} />
        <Kpi icon="cash" label="Gross profit (delivered)" value={formatTaka(s.grossProfit)} delta={change(s.grossProfit, p.grossProfit)}
          sub={s.missingCostUnits ? `${s.missingCostUnits} pcs have no cost price` : 'sales minus product cost'} />
        <Kpi icon="star" label="Profit after ads" value={formatTaka(s.profitAfterAds)} delta={change(s.profitAfterAds, p.profitAfterAds)}
          sub="gross profit minus ad spend" />
        <Kpi icon="tag" label="Ads share of sales" value={s.adShare === null ? '—' : `${s.adShare}%`} goodDown
          delta={s.adShare !== null && p.adShare !== null ? Math.round((s.adShare - p.adShare) * 10) / 10 : null} points sub="ad spend ÷ delivered sales" />
        <Kpi icon="clock" label="Ad spend per day" value={formatTaka(Math.round(s.spend / Math.max(1, days.length)))} sub={`over ${days.length} day${days.length === 1 ? '' : 's'}`} />
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Day by day" icon="calendar" note="Ad money that day and the orders placed that day.">
          {days.length ? (
            <div className="max-h-[420px] overflow-y-auto">
              <MiniTable head={['Day', 'Ad spend', 'Orders', 'Delivered', 'Per order']}
                rows={[...r.daily].reverse().map((d) => [formatDate(d.day), d.spend ? formatTaka(d.spend) : '—', String(d.orders), String(d.delivered), money(d.costPerOrder)])} />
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
