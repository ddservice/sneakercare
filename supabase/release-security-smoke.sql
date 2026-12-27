-- Run within release-db's transaction. Any unexpected write aborts the release.
do $$ begin
 if has_function_privilege('anon','public.fn_consume_stock_outflow(uuid,uuid,numeric)','execute')
   or has_function_privilege('authenticated','public.fn_consume_stock_outflow(uuid,uuid,numeric)','execute')
   or has_function_privilege('anon','extension_layer.fn_generate_document_number(character varying,character varying,character varying,uuid)','execute') then
   raise exception 'Unsafe RPC grant remains';
 end if;
 if has_table_privilege('authenticated','public.sc_receipt_posts','insert') or has_table_privilege('authenticated','public.sc_receipt_posts','update') then
   raise exception 'Direct ledger writes remain';
 end if;
 if has_table_privilege('authenticated','public.sc_opex','insert') or has_table_privilege('authenticated','public.sc_expense_entries','update')
 or has_table_privilege('authenticated','public.sc_wht_certificates','delete') or has_table_privilege('authenticated','public.user_branch_access','insert')
 or has_table_privilege('authenticated','public.user_branch_access','delete') or has_function_privilege('authenticated','public.rrs_create_expense(uuid,uuid,text,jsonb)','execute')
 or has_function_privilege('anon','public.rrs_delete_expense(uuid,uuid,text,jsonb)','execute') then raise exception 'Expense command boundary missing';end if;
 if has_function_privilege('anon','public.inv_fn_update_purchase_receipt(uuid,jsonb)','execute')
   or has_function_privilege('anon','public.inv_fn_delete_purchase_receipt(uuid,text)','execute')
   or has_table_privilege('authenticated','public.inv_purchase_receipts','update')
   or has_table_privilege('authenticated','public.inv_purchase_receipts','delete') then
   raise exception 'Purchase receipt mutation boundary missing';
 end if;
 if has_table_privilege('authenticated','public.user_module_permissions','insert')
   or has_table_privilege('authenticated','public.user_module_permissions','update')
   or has_table_privilege('authenticated','public.user_module_permissions','delete')
   or has_table_privilege('anon','public.user_module_permissions','select') then
   raise exception 'User module permissions boundary missing';
 end if;
 if has_table_privilege('authenticated','public.sc_cash_shifts','insert')
   or has_table_privilege('authenticated','public.sc_cash_shifts','update')
   or has_table_privilege('authenticated','public.sc_cash_shifts','delete')
   or has_table_privilege('anon','public.sc_cash_shifts','select')
   or has_table_privilege('authenticated','public.sc_cash_shift_outs','insert')
   or has_table_privilege('authenticated','public.sc_cash_shift_outs','delete')
   or has_table_privilege('authenticated','public.inv_stock_count_sessions','insert')
   or has_table_privilege('authenticated','public.inv_stock_count_sessions','delete')
   or has_table_privilege('anon','public.inv_stock_count_sessions','select')
   or has_table_privilege('authenticated','public.sc_cashier_pins','select')
   or has_table_privilege('anon','public.sc_cashier_pins','select')
   or has_function_privilege('authenticated','public.rrs_settle_service_order(uuid,uuid,text,jsonb)','execute')
   or has_function_privilege('anon','public.rrs_settle_service_order(uuid,uuid,text,jsonb)','execute')
   or has_function_privilege('authenticated','public.rrs_switch_order_payment_method(uuid,uuid,text,jsonb)','execute')
   or has_function_privilege('anon','public.rrs_switch_order_payment_method(uuid,uuid,text,jsonb)','execute') then
   raise exception 'Receipt settle, switch, petty cash, or cashier pin boundary missing';
 end if;
 if not exists(select 1 from pg_trigger where tgrelid='public.profiles'::regclass and tgname='rrs_guard_profile') then raise exception 'Profile guard missing'; end if;
end $$;
do $$ declare actor uuid; begin
 select id into actor from public.profiles where role='admin' and is_active limit 1;
 if actor is null then raise exception 'No active admin for smoke test'; end if;
 perform set_config('request.jwt.claim.sub',actor::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated')::text,true);
end $$;
set local role authenticated;
do $$ begin
 begin
  update public.profiles set role='super_admin' where id=auth.uid();
  raise exception 'Profile escalation was permitted';
 exception when insufficient_privilege then null;
 end;
 if exists(select 1 from public.inv_v_item_stock v where not public.fn_can_access_branch(v.branch_id)) then
  raise exception 'Cross-tenant inventory view rows remain';
 end if;
 begin
  perform public.inv_fn_delete_purchase_receipt(gen_random_uuid(),'smoke');
  raise exception 'Non-super-admin purchase delete was permitted';
 exception when insufficient_privilege then null;
 end;
end $$;
reset role;
do $$ begin
 perform set_config('request.jwt.claim.sub','',true);
 perform set_config('request.jwt.claims','{}',true);
end $$;
select 'SECURITY_SMOKE_PASS';
