-- 0081 — A note box on the product page, above "About this item" (as on
-- e-helper, its 0106 + 0111).
--
-- products.note: a product's own note. The text may hold **bold**,
--   [big]…[/big] and [small]…[/small] marks. Empty = no box.
-- store_settings.product_note: the shop's note, written once (from any
--   product's Note box) and shown on every product that uses it.
-- products.note_mode:
--   'shop' — show the shop note (the default, also for new and imported products)
--   'own'  — show this product's own note (products.note)
--   'none' — no note on this product
-- Safe to run again.

begin;

alter table public.products add column if not exists note text;
alter table public.products drop constraint if exists products_note_length;
alter table public.products add constraint products_note_length check (note is null or length(note) <= 2000);

alter table public.store_settings add column if not exists product_note text;
alter table public.store_settings drop constraint if exists store_settings_product_note_length;
alter table public.store_settings add constraint store_settings_product_note_length check (product_note is null or length(product_note) <= 2000);

alter table public.products add column if not exists note_mode text not null default 'shop';
alter table public.products drop constraint if exists products_note_mode_check;
alter table public.products add constraint products_note_mode_check check (note_mode in ('shop', 'own', 'none'));
update public.products set note_mode = 'own' where note is not null and btrim(note) <> '' and note_mode = 'shop';

-- Staff who may edit products may also change the shop note (it is written
-- from the product page), without needing the store-settings permission.
create or replace function public.save_shop_product_note(p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.require_permission('catalog');
  if char_length(coalesce(p_note, '')) > 2000 then
    raise exception using message = 'INVALID_INPUT', detail = jsonb_build_object('field', 'shopNote', 'reason', 'At most 2000 characters')::text;
  end if;
  update public.store_settings set product_note = nullif(btrim(coalesce(p_note, '')), '') where id = 1;
end;
$$;
revoke all on function public.save_shop_product_note(text) from public, anon;
grant execute on function public.save_shop_product_note(text) to authenticated;

commit;
