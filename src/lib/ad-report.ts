/**
 * The Facebook ad report: the advertising money entered in Accounting >
 * Expenses (category Advertising) set against the orders placed in the same
 * days. The shop does not know which ad brought which order, so every order of
 * the period counts. Pure (tested); the page only loads rows and draws them.
 */

import { buildReport, type ReportOrder } from './advanced-report';

export type AdExpense = { id: string; spent_on: string; amount: number | string; paid_via: string; reference: string | null; note: string | null };

const r2 = (x: number) => Math.round(x * 100) / 100;
const per = (a: number, b: number) => (b > 0 ? r2(a / b) : null);

export function buildAdReport(orders: ReportOrder[], expenses: AdExpense[], days: string[]) {
  const r = buildReport(orders, { days });
  const s = r.summary;
  const spend = r2(expenses.reduce((sum, e) => sum + Number(e.amount || 0), 0));

  const spendByDay = new Map<string, number>();
  for (const e of expenses) spendByDay.set(e.spent_on, (spendByDay.get(e.spent_on) ?? 0) + Number(e.amount || 0));

  return {
    summary: {
      spend,
      orders: s.orders,
      delivered: s.delivered,
      sales: s.productRevenue,
      grossProfit: s.grossProfit,
      missingCostUnits: s.missingCostUnits,
      /** Ad money per order placed / per order delivered. */
      costPerOrder: per(spend, s.orders),
      costPerDelivered: per(spend, s.delivered),
      /** ROAS: delivered product income for every 1 Taka of ads. */
      roas: per(s.productRevenue, spend),
      /** ROAS on everything ordered (what Facebook counts as purchases), before cancels and returns. */
      orderValue: s.value,
      roasOrdered: per(s.value, spend),
      /** The ROAS at which ads eat the whole gross profit: below it the ads lose money. */
      breakEvenRoas: s.grossProfit > 0 ? per(s.productRevenue, s.grossProfit) : null,
      /** Ad money as a share of delivered product income. */
      adShare: s.productRevenue > 0 ? Math.round((spend / s.productRevenue) * 1000) / 10 : null,
      profitAfterAds: r2(s.grossProfit - spend),
      active: s.active,
    },
    daily: r.daily.map((d) => {
      const daySpend = r2(spendByDay.get(d.day) ?? 0);
      return { day: d.day, spend: daySpend, orders: d.orders, value: r2(d.value), delivered: d.delivered, costPerOrder: per(daySpend, d.orders), roas: per(d.value, daySpend) };
    }),
    sources: r.sources.filter((x) => x.key !== 'coupon'),
    expenses: [...expenses].sort((a, b) => (a.spent_on < b.spent_on ? 1 : a.spent_on > b.spent_on ? -1 : 0)),
  };
}
