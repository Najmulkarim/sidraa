-- 0085: the shop's own "order confirmed" WhatsApp message (Orders → WhatsApp button). Empty = the built-in text.
alter table public.store_settings add column if not exists whatsapp_order_text text;
alter table public.store_settings drop constraint if exists store_settings_whatsapp_order_text_len;
alter table public.store_settings add constraint store_settings_whatsapp_order_text_len check (whatsapp_order_text is null or char_length(whatsapp_order_text) <= 3000);
select count(*) as whatsapp_text_column from information_schema.columns where table_schema = 'public' and table_name = 'store_settings' and column_name = 'whatsapp_order_text';
