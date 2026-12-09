-- 0083 — Products imported with Size in the first option and Color in the
-- second (SKU-0046) get Color first: the first option is the one shown on
-- top of the product page with the photos, sizes then show below it.
-- Swaps the two options' names and every variation's values. Only products
-- whose first option is named like a size and second like a colour.
-- Safe to run again (once swapped, nothing matches).

begin;

with p as (
  update public.products
     set color_label = size_label, size_label = color_label
   where color_label ~* '^(size|সাইজ)$' and size_label ~* 'colou?r|রং|রঙ'
  returning id, sku
)
update public.product_variants v
   set color = v.size, size = v.color
  from p
 where v.product_id = p.id;

commit;

select sku, color_label, size_label from public.products where sku = 'SKU-0046';
