import { describe, expect, it } from 'vitest';
import { buildAdReport, type AdExpense } from '@/lib/ad-report';
import type { ReportOrder } from '@/lib/advanced-report';

const o = (p: Partial<ReportOrder>): ReportOrder => ({
  id: Math.random().toString(36), status: 'pending', total: 1000, created_at: '2026-11-10T04:00:00Z',
  confirmed_at: null, shipped_at: null, delivered_at: null, courier_sent_at: null, source: 'website', landing_slug: null,
  coupon_code: null, district: 'Dhaka', courier: null, courier_consignment_id: null, assigned_to: null, customer_phone: '01711000001', items: [], ...p,
});
const ad = (spent_on: string, amount: number, note: string | null = null): AdExpense => ({ id: spent_on + amount, spent_on, amount, paid_via: 'card', reference: null, note });
const sold = (price: number, cost: number) => [{ product_id: 'p1', product_name: 'Dress', quantity: 1, line_total: price, unit_cost: cost }];

describe('Facebook ad report', () => {
  it('sets ad money against orders, deliveries and profit', () => {
    const r = buildAdReport(
      [
        o({ status: 'delivered', items: sold(1500, 700) }),
        o({ status: 'delivered', items: sold(1500, 700), created_at: '2026-11-11T04:00:00Z' }),
        o({ status: 'returned', items: sold(1500, 700) }),
        o({ status: 'pending', created_at: '2026-11-11T04:00:00Z' }),
      ],
      [ad('2026-11-10', 600, 'Winter campaign'), ad('2026-11-11', '400' as unknown as number)],
      ['2026-11-10', '2026-11-11'],
    );
    expect(r.summary).toMatchObject({
      spend: 1000, orders: 4, delivered: 2, sales: 3000, grossProfit: 1600,
      costPerOrder: 250, costPerDelivered: 500, roas: 3, orderValue: 4000, roasOrdered: 4, breakEvenRoas: 1.88, adShare: 33.3, profitAfterAds: 600, active: 1,
    });
    expect(r.daily).toEqual([
      { day: '2026-11-10', spend: 600, orders: 2, value: 2000, delivered: 1, costPerOrder: 300, roas: 3.33 },
      { day: '2026-11-11', spend: 400, orders: 2, value: 2000, delivered: 1, costPerOrder: 200, roas: 5 },
    ]);
    expect(r.expenses.map((e) => e.spent_on)).toEqual(['2026-11-11', '2026-11-10']);
  });

  it('shows no per-order cost when nothing was spent or ordered', () => {
    const r = buildAdReport([], [], ['2026-11-10']);
    expect(r.summary).toMatchObject({ spend: 0, costPerOrder: null, costPerDelivered: null, roas: null, roasOrdered: null, breakEvenRoas: null, adShare: null, profitAfterAds: 0 });
  });
});
