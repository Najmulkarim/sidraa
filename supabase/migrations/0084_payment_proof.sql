-- 0084: screenshot of a manual bKash / Nagad payment (as on e-helper).
--   * orders.payment_proof_path: the screenshot the customer may add at
--     checkout next to the Transaction ID;
--   * storage bucket payment-slips: private, no policies - only the server
--     (service key) writes and reads it; staff open a screenshot through a
--     short-lived signed link.
-- Safe to run again.

begin;

alter table public.orders
  add column if not exists payment_proof_path text check (payment_proof_path is null or length(payment_proof_path) <= 300);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('payment-slips', 'payment-slips', false, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do nothing;

commit;

select count(*) as payment_slips_bucket from storage.buckets where id = 'payment-slips';
