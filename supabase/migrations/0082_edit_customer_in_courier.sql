-- 0082 — The customer's name, phone and address can be changed while the
-- parcel is with the courier (In courier). Staff then fix it in the courier's
-- panel by hand; the order's notes say so. Closed orders stay locked.
-- Changes only update_order_customer. Safe to run again.

do $$
declare
  v_def text := pg_get_functiondef('public.update_order_customer(uuid, jsonb)'::regprocedure);
  v_old text := $o$if v_order.status not in ('pending', 'confirmed', 'processing', 'hold', 'ship_later') then$o$;
  v_new text := $n$if v_order.status not in ('pending', 'confirmed', 'processing', 'hold', 'ship_later', 'shipped') then$n$;
  v_old_note text := $o$values (p_order_id, 'system', 'Customer details edited', auth.uid());$o$;
  v_new_note text := $n$values (p_order_id, 'system', case when v_order.status = 'shipped'
      then 'Customer details edited while with the courier: change them in the courier panel too'
      else 'Customer details edited' end, auth.uid());$n$;
begin
  if position(v_old in v_def) > 0 then
    v_def := replace(replace(v_def, v_old, v_new), v_old_note, v_new_note);
    execute v_def;
  elsif position(v_new in v_def) > 0 then
    null; -- already changed
  else
    raise exception 'update_order_customer is not the expected version — nothing was changed';
  end if;
end $$;
