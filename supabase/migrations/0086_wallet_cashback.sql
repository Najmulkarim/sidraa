-- Wallet cashback (bKash and Nagad), as on e-helper: a shop that gives customers
-- money back for paying by bKash or Nagad (e.g. 10%) sets each rate in
-- Settings -> Payments. When a wallet payment is marked paid, the order keeps the
-- cashback in Taka (a snapshot, so changing the rate later does not rewrite old
-- orders), and Accounting counts it as a cost. Only schema public is touched.

alter table public.payment_settings
  add column if not exists bkash_cashback_pct numeric(5,2) not null default 0
  check (bkash_cashback_pct >= 0 and bkash_cashback_pct <= 100);
alter table public.payment_settings
  add column if not exists nagad_cashback_pct numeric(5,2) not null default 0
  check (nagad_cashback_pct >= 0 and nagad_cashback_pct <= 100);

-- The name says bKash (as on e-helper) but it holds the cashback of any wallet.
alter table public.orders
  add column if not exists bkash_cashback numeric(12,2)
  check (bkash_cashback is null or bkash_cashback >= 0);
comment on column public.orders.bkash_cashback is
  'Cashback in Taka given to the customer for paying by wallet (bKash, Nagad), at the shop rate when marked paid. A cost in Accounting.';

-- The wallet part of what was paid: before delivery the whole paid amount; after
-- delivery the amount paid before it (cash at the door is not a wallet).
create or replace function public.bkash_cashback_for(o public.orders, pct numeric)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select case when coalesce(pct, 0) > 0
              then round(least(coalesce(o.paid_before_delivery, o.paid_amount), o.total) * pct / 100, 2)
         end
$$;
revoke execute on function public.bkash_cashback_for(public.orders, numeric) from public, anon;

-- The shop's cashback rate for one payment method (0 = none; cash on delivery never).
create or replace function public.wallet_cashback_pct(p_method text)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select case p_method when 'bkash' then s.bkash_cashback_pct
                       when 'nagad' then s.nagad_cashback_pct
                       else 0 end
    from public.payment_settings s
   where s.id = 1
$$;
revoke execute on function public.wallet_cashback_pct(text) from public, anon, authenticated;

-- Marked paid by a wallet -> the cashback is worked out once, at the rate of that moment.
-- No longer paid (or not a wallet) -> none.
create or replace function public.orders_bkash_cashback()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.payment_method in ('bkash', 'nagad') and new.payment_status = 'paid' and new.paid_amount > 0 then
    if tg_op = 'INSERT' or old.payment_status is distinct from 'paid' or old.payment_method is distinct from new.payment_method then
      new.bkash_cashback := public.bkash_cashback_for(new, public.wallet_cashback_pct(new.payment_method));
    end if;
  else
    new.bkash_cashback := null;
  end if;
  return new;
end;
$$;
revoke execute on function public.orders_bkash_cashback() from public, anon, authenticated;

drop trigger if exists orders_bkash_cashback on public.orders;
create trigger orders_bkash_cashback
  before insert or update of payment_status, payment_method on public.orders
  for each row execute function public.orders_bkash_cashback();

-- Settings -> Payments saved: wallet-paid orders without a cashback get one at
-- the rate of their own method. Orders that already have one keep it.
-- Server only (the settings action runs with the service role).
create or replace function public.apply_bkash_cashback()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
begin
  update public.orders o
     set bkash_cashback = public.bkash_cashback_for(o, public.wallet_cashback_pct(o.payment_method))
   where o.payment_method in ('bkash', 'nagad') and o.payment_status = 'paid'
     and o.paid_amount > 0 and o.bkash_cashback is null and o.deleted_at is null
     and coalesce(public.wallet_cashback_pct(o.payment_method), 0) > 0;
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke execute on function public.apply_bkash_cashback() from public, anon, authenticated;
grant execute on function public.apply_bkash_cashback() to service_role;

-- Profit & loss: the cashback is a cost (inside expenses_total and each bucket's expenses).
create or replace function public.accounting_pnl(p_from date, p_to date, p_group text default 'day')
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  r tstzrange;
  g text := case when p_group in ('day', 'week', 'month', 'year') then p_group else 'day' end;
  v jsonb;
begin
  perform public.require_permission('revenue');
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 3700 then
    raise exception using message = 'INVALID_INPUT', detail = jsonb_build_object('field', 'range', 'reason', 'Choose a period of up to ten years')::text;
  end if;
  if g = 'day' and p_to - p_from > 400 then g := 'month'; end if;
  r := public.dhaka_range(p_from, p_to);

  with o0 as (
    select o.*, least(o.paid_amount, o.total) as got
      from public.orders o
     where o.status = 'delivered' and o.deleted_at is null and o.delivered_at <@ r
  ), d as (
    select o.id, (o.delivered_at at time zone 'Asia/Dhaka')::date as day,
           case o.courier_outcome when 'exchange' then 0
                                  when 'partial' then greatest(o.got - o.delivery_charge + o.discount, 0)
                                  else o.subtotal end as subtotal,
           case when o.courier_outcome = 'exchange' then 0 else o.discount end as discount,
           case when o.courier_outcome = 'exchange' then o.got else o.delivery_charge end as delivery_charge,
           case when o.courier_outcome in ('partial', 'exchange') then o.got else o.total end as total,
           case when o.courier_outcome in ('partial', 'exchange') then 0 else greatest(o.total - o.paid_amount, 0) end as short,
           (o.courier is not null and o.courier_consignment_id is not null) as by_courier,
           o.courier_charge as charge,
           case when o.courier is not null and o.courier_consignment_id is not null then
             coalesce(o.courier_cod_fee,
                      round(greatest(o.got - coalesce(o.paid_before_delivery, 0), 0)
                            * public.courier_cod_rate_at(o.courier, o.courier_sent_at) / 100, 2))
           else 0 end as cod_fee,
           coalesce(o.bkash_cashback, 0) as cashback
      from o0 o
  ), items as (
    select d.day, di.quantity, di.unit_cost
      from d cross join lateral public.delivered_items(d.id) di
  ), e as (
    select x.spent_on as day, x.category, x.amount
      from public.expenses x
     where x.spent_on between p_from and p_to
  ), ret as (
    select (o.returned_at at time zone 'Asia/Dhaka')::date as day, o.total, coalesce(o.courier_charge, o.delivery_charge) as cost,
           o.paid_amount as paid,
           case when o.courier is not null and o.courier_consignment_id is not null and o.paid_amount > 0 then
             coalesce(o.courier_cod_fee, round(o.paid_amount * public.courier_cod_rate_at(o.courier, o.courier_sent_at) / 100, 2))
           else 0 end as cod_fee,
           case when o.paid_amount > 0 then coalesce(o.bkash_cashback, 0) else 0 end as cashback
      from public.orders o
     where o.status = 'returned' and o.deleted_at is null and o.returned_at <@ r
  )
  select jsonb_build_object(
    'from', p_from, 'to', p_to, 'group', g,
    'orders',           (select count(*) from d),
    'product_sales',    (select coalesce(sum(subtotal), 0) from d),
    'discounts',        (select coalesce(sum(discount), 0) from d),
    'delivery_income',  (select coalesce(sum(delivery_charge), 0) from d),
    'short_at_door',    (select coalesce(sum(short), 0) from d),
    'short_orders',     (select count(*) from d where short > 0),
    'return_income',    (select coalesce(sum(paid), 0) from ret),
    'paid_returns',     (select count(*) from ret where paid > 0),
    'income',           (select coalesce(sum(total - short), 0) from d) + (select coalesce(sum(paid), 0) from ret),
    'units',            (select coalesce(sum(quantity), 0) from items),
    'cogs',             (select coalesce(sum(quantity * unit_cost), 0) from items where unit_cost is not null),
    'units_missing_cost', (select coalesce(sum(quantity), 0) from items where unit_cost is null),
    'expenses',         (select coalesce(jsonb_object_agg(category, amt), '{}'::jsonb) from (select category, sum(amount) as amt from e group by category) s),
    'return_delivery',  (select coalesce(sum(cost), 0) from ret),
    'courier_delivery', (select coalesce(sum(charge), 0) from d where by_courier),
    'courier_orders',   (select count(*) from d where by_courier),
    'courier_missing',  (select count(*) from d where by_courier and charge is null),
    'cod_fees',         (select coalesce(sum(cod_fee), 0) from d) + (select coalesce(sum(cod_fee), 0) from ret),
    'bkash_cashback',   (select coalesce(sum(cashback), 0) from d) + (select coalesce(sum(cashback), 0) from ret),
    'cashback_orders',  (select count(*) from d where cashback > 0) + (select count(*) from ret where cashback > 0),
    'expenses_total',   (select coalesce(sum(amount), 0) from e) + (select coalesce(sum(cost), 0) from ret)
                        + (select coalesce(sum(charge), 0) from d where by_courier)
                        + (select coalesce(sum(cod_fee), 0) from d) + (select coalesce(sum(cod_fee), 0) from ret)
                        + (select coalesce(sum(cashback), 0) from d) + (select coalesce(sum(cashback), 0) from ret),
    'returned_orders',  (select count(*) from ret),
    'returned_value',   (select coalesce(sum(total), 0) from ret),
    'buckets', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'start', b.k,
               'orders', coalesce(i.n, 0),
               'returns', coalesce(y.n, 0),
               'income', coalesce(i.inc, 0) + coalesce(y.paid, 0),
               'cogs', coalesce(c.cogs, 0),
               'expenses', coalesce(x.amt, 0) + coalesce(y.amt, 0) + coalesce(i.courier, 0)) order by b.k), '[]'::jsonb)
        from (select distinct public.accounting_bucket(gs::date, g) as k from generate_series(p_from, p_to, interval '1 day') gs) b
        left join (select public.accounting_bucket(day, g) as k, sum(total - short) as inc, count(*) as n,
                          sum(case when by_courier then coalesce(charge, 0) else 0 end) + sum(cod_fee) + sum(cashback) as courier from d group by 1) i on i.k = b.k
        left join (select public.accounting_bucket(day, g) as k, sum(quantity * unit_cost) as cogs from items where unit_cost is not null group by 1) c on c.k = b.k
        left join (select public.accounting_bucket(day, g) as k, sum(amount) as amt from e group by 1) x on x.k = b.k
        left join (select public.accounting_bucket(day, g) as k, sum(cost) + sum(cod_fee) + sum(cashback) as amt, sum(paid) as paid, count(*) as n from ret group by 1) y on y.k = b.k
    )
  ) into v;
  return v;
end;
$$;

revoke execute on function public.accounting_pnl(date, date, text) from public, anon;
grant execute on function public.accounting_pnl(date, date, text) to authenticated;

select 'wallet_cashback' as done, count(*) as columns
  from information_schema.columns
 where table_schema = 'public'
   and ((table_name = 'payment_settings' and column_name in ('bkash_cashback_pct', 'nagad_cashback_pct'))
     or (table_name = 'orders' and column_name = 'bkash_cashback'));
