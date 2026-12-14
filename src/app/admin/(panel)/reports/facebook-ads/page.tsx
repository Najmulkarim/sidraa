import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { daysBetween, Empty, loadOrders } from '@/components/admin/AdvancedReport';
import { DateRangePicker } from '@/components/admin/DateRangePicker';
import { Icon, type IconName } from '@/components/icons';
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

/** One colour per idea, used the same way across the page. */
const C = { fb: '#1877f2', sales: '#7c3aed', cost: '#64748b', gross: '#0d9488', kept: '#16a34a', loss: '#e11d48', even: '#f59e0b', orders: '#ea580c', pink: '#db2777' };

function Pill({ v, goodDown = false, onColour = false, suffix = '' }: { v: number | null | undefined; goodDown?: boolean; onColour?: boolean; suffix?: string }) {
  if (v === null || v === undefined || v === 0) return null;
  const good = goodDown ? v < 0 : v > 0;
  const tone = onColour ? 'bg-white/20 text-white' : good ? 'bg-ok/12 text-ok' : 'bg-bad/10 text-bad';
  return <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-bold ${tone}`} title="Change from the period before">{v > 0 ? '▲' : '▼'} {Math.abs(v)}%{suffix}</span>;
}

function Sign({ children }: { children: string }) {
  return <span className="hidden h-8 w-8 place-items-center place-self-center rounded-full bg-soft text-lg font-bold text-muted lg:grid" aria-hidden>{children}</span>;
}

function Step({ label, value, sub, delta, goodDown = false, colour, solid = false }: { label: string; value: number; sub?: string; delta?: number | null; goodDown?: boolean; colour: string; solid?: boolean }) {
  return (
    <div className="relative overflow-hidden rounded-2xl border p-4"
      style={solid ? { background: `linear-gradient(135deg, ${colour}, ${colour}cc)`, borderColor: colour, color: '#fff' } : { background: `${colour}12`, borderColor: `${colour}40` }}>
      <span className="absolute inset-x-0 top-0 h-1" style={{ background: colour }} aria-hidden />
      <p className={`text-[12px] font-bold uppercase tracking-wide ${solid ? 'text-white/85' : ''}`} style={solid ? undefined : { color: colour }}>{label}</p>
      <p className={`mt-1 font-extrabold leading-tight ${solid ? 'text-[1.8rem]' : 'text-[1.4rem]'}`}>{formatTaka(value)}</p>
      {sub && <p className={`mt-0.5 text-[11.5px] ${solid ? 'text-white/85' : 'text-muted'}`}>{sub}</p>}
      {delta !== undefined && <div className="mt-2"><Pill v={delta} goodDown={goodDown} onColour={solid} /></div>}
    </div>
  );
}

function RoasCard({ title, value, sub, delta, from, to, children }: { title: string; value: string; sub: string; delta?: number | null; from: string; to: string; children?: ReactNode }) {
  return (
    <div className="relative overflow-hidden rounded-2xl p-5 text-white shadow-sm" style={{ background: `linear-gradient(135deg, ${from}, ${to})` }}>
      <span className="absolute -right-8 -top-10 h-32 w-32 rounded-full bg-white/10" aria-hidden />
      <span className="absolute -bottom-12 right-10 h-24 w-24 rounded-full bg-white/10" aria-hidden />
      <p className="relative text-[12px] font-bold uppercase tracking-wider text-white/85">{title}</p>
      <p className="relative mt-1 text-[2.8rem] font-black leading-none">{value}</p>
      <p className="relative mt-2 text-[12.5px] text-white/90">{sub}</p>
      <div className="relative mt-2 flex flex-wrap items-center gap-2">{delta !== undefined && <Pill v={delta} onColour suffix=" vs before" />}{children}</div>
    </div>
  );
}

function ColourKpi({ icon, label, value, sub, delta, goodDown = false, colour }: { icon: IconName; label: string; value: string; sub?: string; delta?: number | null; goodDown?: boolean; colour: string }) {
  return (
    <div className="card relative overflow-hidden p-4">
      <span className="absolute inset-y-0 left-0 w-1" style={{ background: colour }} aria-hidden />
      <div className="flex items-center justify-between gap-2">
        <span className="grid h-9 w-9 place-items-center rounded-xl" style={{ background: `${colour}1f`, color: colour }}><Icon name={icon} size={17} /></span>
        <Pill v={delta} goodDown={goodDown} />
      </div>
      <p className="mt-2 text-[12.5px] font-medium text-muted">{label}</p>
      <p className="text-[1.5rem] font-extrabold leading-tight" style={{ color: colour }}>{value}</p>
      {sub && <p className="mt-0.5 text-[12px] text-muted">{sub}</p>}
    </div>
  );
}

function Panel({ title, note, icon, colour, children }: { title: string; note?: string; icon: IconName; colour: string; children: ReactNode }) {
  return (
    <section className="card overflow-hidden">
      <div className="flex items-center gap-3 border-b border-line px-5 py-3.5" style={{ background: `linear-gradient(90deg, ${colour}14, transparent)` }}>
        <span className="grid h-9 w-9 place-items-center rounded-xl text-white" style={{ background: colour }}><Icon name={icon} size={16} /></span>
        <div>
          <h2 className="font-semibold leading-tight">{title}</h2>
          {note && <p className="text-[12px] text-muted">{note}</p>}
        </div>
      </div>
      <div className="p-5">{children}</div>
    </section>
  );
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

  const paying = s.roas !== null && s.breakEvenRoas !== null ? s.roas >= s.breakEvenRoas : null;
  const maxSpend = Math.max(1, ...r.daily.map((d) => d.spend));
  const maxSourceOrders = Math.max(1, ...r.sources.map((x) => x.orders));
  const sourceColour = { website: C.fb, landing: C.sales, manual: C.orders } as Record<string, string>;
  const gauge = s.roas !== null && s.breakEvenRoas !== null ? Math.max(s.roas, s.breakEvenRoas) * 1.25 : 0;

  return (
    <div className="space-y-6">
      <header className="relative overflow-hidden rounded-2xl p-5 text-white shadow-sm md:p-6" style={{ background: `linear-gradient(120deg, ${C.fb}, ${C.sales})` }}>
        <span className="absolute -right-10 -top-16 h-48 w-48 rounded-full bg-white/10" aria-hidden />
        <span className="absolute bottom-[-60px] left-1/3 h-36 w-36 rounded-full bg-white/10" aria-hidden />
        <div className="relative flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1.5">
            <Link href={back} className="text-[13px] font-medium text-white/80 hover:text-white">← Reports</Link>
            <h1 className="flex items-center gap-2.5 text-2xl font-extrabold tracking-tight md:text-[1.75rem]">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-white text-[#1877f2]"><Icon name="facebook" size={22} /></span> Facebook Ad report
            </h1>
            <p className="max-w-2xl text-[13.5px] text-white/85">
              Ad money spent {formatDate(range.from)} – {formatDate(range.to)} against the orders placed in the same days · compared with the {days.length} day{days.length === 1 ? '' : 's'} before.
            </p>
          </div>
          <div className="rounded-xl bg-white/95 p-1 text-ink shadow-sm">
            <DateRangePicker basePath={BASE} preset={range.preset} from={range.from} to={range.to} today={dhakaToday()} />
          </div>
        </div>
      </header>

      {s.spend === 0 && (
        <p className="rounded-xl border border-warn/30 bg-warn/10 px-4 py-3 text-sm">
          No ad money is entered for these days. Add each Facebook payment in <Link href="/admin/accounting" className="font-semibold underline">Accounting</Link> → Expenses with the category <b>Advertising</b> (put the campaign name in the note), and it shows here.
        </p>
      )}

      {/* ROAS first: the number that says whether the ads pay. */}
      <section className="grid gap-4 md:grid-cols-3">
        <RoasCard title="ROAS · delivered" value={x(s.roas)} delta={diff(s.roas, p.roas)}
          from={paying === false ? C.loss : C.kept} to={paying === false ? '#be123c' : C.gross}
          sub={`${formatTaka(s.sales)} delivered sales ÷ ${formatTaka(s.spend)} ad spend`}>
          {paying !== null && <span className="rounded-full bg-white px-2.5 py-0.5 text-[11.5px] font-extrabold" style={{ color: paying ? C.kept : C.loss }}>{paying ? '✓ Ads are paying' : '✕ Ads are losing money'}</span>}
        </RoasCard>
        <RoasCard title="ROAS · all orders placed" value={x(s.roasOrdered)} delta={diff(s.roasOrdered, p.roasOrdered)} from={C.fb} to="#4f46e5"
          sub={`${formatTaka(s.orderValue)} ordered ÷ ${formatTaka(s.spend)} · as Facebook counts it, before cancels and returns`} />
        <RoasCard title="Break-even ROAS" value={x(s.breakEvenRoas)} from={C.even} to={C.orders}
          sub={s.breakEvenRoas === null ? 'Shows once orders are delivered.' : `Below ${x(s.breakEvenRoas)} the ads cost more than the products earn.`}>
          {gauge > 0 && (
            <div className="w-full pt-1">
              <div className="relative h-2.5 rounded-full bg-white/30">
                <span className="absolute inset-y-0 left-0 rounded-full bg-white" style={{ width: `${Math.min(100, (s.roas! / gauge) * 100)}%` }} />
                <span className="absolute -top-1 h-4.5 w-1 rounded bg-ink" style={{ left: `${(s.breakEvenRoas! / gauge) * 100}%` }} title="Break-even" />
              </div>
              <p className="mt-1 text-[11px] text-white/85">White bar = your ROAS ({x(s.roas)}) · dark mark = break-even</p>
            </div>
          )}
        </RoasCard>
      </section>

      {/* The totals as a money flow: sales, minus product cost, minus ads, what is left. */}
      <Panel title="Where the money went" icon="cash" colour={C.sales} note="Delivered sales, minus what the products cost, minus the ads = what the shop kept.">
        <div className="space-y-5">
          <div className="grid items-stretch gap-2.5 sm:grid-cols-2 lg:grid-cols-[1fr_auto_1fr_auto_1fr_auto_1fr_auto_1.2fr]">
            <Step label="Delivered sales" colour={C.sales} value={s.sales} delta={change(s.sales, p.sales)} sub={`${formatTaka(s.orderValue)} ordered in all`} />
            <Sign>−</Sign>
            <Step label="Product cost" colour={C.cost} value={productCost} sub={s.missingCostUnits ? `${s.missingCostUnits} pcs have no cost price` : 'buying price of what was delivered'} />
            <Sign>=</Sign>
            <Step label="Gross profit" colour={C.gross} value={s.grossProfit} delta={change(s.grossProfit, p.grossProfit)} sub={s.sales ? `${Math.round((s.grossProfit / s.sales) * 100)}% of sales` : ''} />
            <Sign>−</Sign>
            <Step label="Ad spend" colour={C.fb} value={s.spend} delta={change(s.spend, p.spend)} goodDown sub={`${r.expenses.length} payment${r.expenses.length === 1 ? '' : 's'} · ${formatTaka(Math.round(s.spend / Math.max(1, days.length)))}/day`} />
            <Sign>=</Sign>
            <Step label="Profit after ads" solid colour={s.profitAfterAds >= 0 ? C.kept : C.loss} value={s.profitAfterAds} delta={change(s.profitAfterAds, p.profitAfterAds)}
              sub={s.sales ? `${Math.round((s.profitAfterAds / s.sales) * 100)}% of sales kept` : ''} />
          </div>

          {s.sales > 0 && (
            <div className="rounded-2xl bg-soft/60 p-4">
              <p className="mb-2 text-[12.5px] font-semibold">Every ৳100 of delivered sales</p>
              <div className="flex h-7 overflow-hidden rounded-full text-[11.5px] font-bold text-white" role="img"
                aria-label={`Of delivered sales: product cost ${share(productCost)}%, ads ${share(s.spend)}%, profit ${share(Math.max(0, s.profitAfterAds))}%`}>
                {([[share(productCost), C.cost, 'Product cost'], [Math.min(share(s.spend), 100 - share(productCost)), C.fb, 'Ads'], [share(Math.max(0, s.profitAfterAds)), C.kept, 'Kept']] as const).map(([w, bg, name]) => w > 0 && (
                  <span key={name} className="grid place-items-center overflow-hidden whitespace-nowrap" style={{ width: `${w}%`, background: bg }} title={`${name} ${w}%`}>{w >= 12 ? `${name} ${w}%` : w >= 6 ? `${w}%` : ''}</span>
                ))}
              </div>
              <ul className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1 text-[12.5px]">
                <li className="inline-flex items-center gap-1.5"><i className="h-3 w-3 rounded-full" style={{ background: C.cost }} /> Product cost <b>৳{Math.round(share(productCost))}</b></li>
                <li className="inline-flex items-center gap-1.5"><i className="h-3 w-3 rounded-full" style={{ background: C.fb }} /> Ads <b>৳{Math.round(s.adShare ?? 0)}</b></li>
                <li className="inline-flex items-center gap-1.5"><i className="h-3 w-3 rounded-full" style={{ background: s.profitAfterAds >= 0 ? C.kept : C.loss }} /> {s.profitAfterAds >= 0 ? 'Kept' : 'Lost'} <b>৳{Math.round(share(Math.abs(s.profitAfterAds)))}</b></li>
              </ul>
            </div>
          )}
        </div>
      </Panel>

      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <ColourKpi icon="cart" colour={C.orders} label="Orders" value={String(s.orders)} delta={change(s.orders, p.orders)}
          sub={`${s.delivered} delivered${s.active ? ` · ${s.active} on the way` : ''}`} />
        <ColourKpi icon="tag" colour={C.pink} label="Cost per order" value={money(s.costPerOrder)} delta={diff(s.costPerOrder, p.costPerOrder)} goodDown sub="ad spend ÷ orders placed" />
        <ColourKpi icon="check" colour={C.gross} label="Cost per delivered order" value={money(s.costPerDelivered)} delta={diff(s.costPerDelivered, p.costPerDelivered)} goodDown sub="ad spend ÷ orders delivered" />
        <ColourKpi icon="facebook" colour={C.fb} label="Ad spend per day" value={formatTaka(Math.round(s.spend / Math.max(1, days.length)))} sub={`${formatTaka(s.spend)} over ${days.length} day${days.length === 1 ? '' : 's'}`} />
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Day by day" icon="calendar" colour={C.orders} note="Ad money and orders placed each day. ROAS = ordered ÷ ad spend; red is below break-even.">
          {days.length ? (
            <div className="max-h-[460px] overflow-y-auto">
              <table className="w-full text-[13px]">
                <thead className="sticky top-0 bg-card text-left text-[11px] font-bold uppercase tracking-wide text-muted">
                  <tr><th className="pb-2">Day</th><th className="pb-2">Ad spend</th><th className="pb-2 text-right">Orders</th><th className="pb-2 text-right">Ordered</th><th className="pb-2 text-right">ROAS</th></tr>
                </thead>
                <tbody className="divide-y divide-line/70">
                  {[...r.daily].reverse().map((d) => {
                    const low = d.roas !== null && s.breakEvenRoas !== null && d.roas < s.breakEvenRoas;
                    return (
                      <tr key={d.day}>
                        <td className="whitespace-nowrap py-2 pr-2 font-medium">{formatDate(d.day)}</td>
                        <td className="w-[38%] py-2 pr-3">
                          {d.spend ? (
                            <div className="flex items-center gap-2">
                              <span className="h-2 rounded-full" style={{ width: `${Math.max(6, (d.spend / maxSpend) * 100)}%`, background: C.fb }} />
                              <span className="whitespace-nowrap text-[12px] font-semibold" style={{ color: C.fb }}>{formatTaka(d.spend)}</span>
                            </div>
                          ) : <span className="text-muted">—</span>}
                        </td>
                        <td className="py-2 text-right font-semibold">{d.orders}</td>
                        <td className="whitespace-nowrap py-2 pl-3 text-right">{formatTaka(d.value)}</td>
                        <td className="py-2 pl-3 text-right">
                          {d.roas === null ? <span className="text-muted">—</span> : (
                            <span className={`inline-block rounded-full px-2 py-0.5 text-[11.5px] font-bold ${low ? 'bg-bad/10 text-bad' : 'bg-ok/12 text-ok'}`}>{x(d.roas)}</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : <Empty />}
        </Panel>
        <div className="space-y-6">
          <Panel title="Ad payments" icon="facebook" colour={C.fb} note="From Accounting → Expenses, category Advertising.">
            {r.expenses.length ? (
              <ul className="max-h-[280px] space-y-2 overflow-y-auto">
                {r.expenses.map((e) => (
                  <li key={e.id} className="flex items-center gap-3 rounded-xl border px-3 py-2.5" style={{ borderColor: `${C.fb}33`, background: `${C.fb}0d` }}>
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-white" style={{ background: C.fb }}><Icon name="facebook" size={15} /></span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-semibold">{e.note || e.reference || 'Advertising'}</p>
                      <p className="text-[11.5px] text-muted">{formatDate(e.spent_on)} · {PAID_VIA[e.paid_via as keyof typeof PAID_VIA] ?? e.paid_via}</p>
                    </div>
                    <span className="whitespace-nowrap text-[14px] font-extrabold" style={{ color: C.fb }}>{formatTaka(Number(e.amount))}</span>
                  </li>
                ))}
              </ul>
            ) : <Empty text="No ad payments in these days." />}
          </Panel>
          <Panel title="Where orders came from" icon="external" colour={C.sales}>
            <ul className="space-y-3">
              {r.sources.map((src) => {
                const colour = sourceColour[src.key] ?? C.cost;
                return (
                  <li key={src.key}>
                    <div className="mb-1 flex items-baseline justify-between gap-2 text-[13px]">
                      <span className="inline-flex items-center gap-2 font-semibold"><i className="h-3 w-3 rounded-full" style={{ background: colour }} />{{ website: 'Website (shop)', landing: 'Landing pages', manual: 'Manual (Messenger, phone…)' }[src.key as 'website' | 'landing' | 'manual']}</span>
                      <span className="text-muted"><b className="text-ink">{src.orders}</b> orders · {formatTaka(src.value)} · {src.delivered} delivered</span>
                    </div>
                    <div className="h-2.5 overflow-hidden rounded-full bg-soft"><div className="h-full rounded-full" style={{ width: `${(src.orders / maxSourceOrders) * 100}%`, background: colour }} /></div>
                  </li>
                );
              })}
            </ul>
          </Panel>
        </div>
      </div>

      <p className="text-[12px] text-muted">
        The shop cannot tell which ad brought which order, so every order placed in these days is counted. Orders still on the way are not delivered yet, so cost per delivered order and profit get better as they arrive.
      </p>
    </div>
  );
}
