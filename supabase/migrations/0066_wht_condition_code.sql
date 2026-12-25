-- ════════════════════════════════════════════════════════════════════════
--  0066_wht_condition_code.sql
--  เพิ่มคอลัมน์ condition_code บน public.sc_wht_certificates
--  ('1' = หักภาษี ณ ที่จ่าย, '2' = ออกให้ตลอดไป/Gross-up, '3' = ออกให้ครั้งเดียว, '4' = อื่นๆ)
--  และอัปเดต rrs_create_expense ให้รองรับ wht_condition = '2' (คำนวณฐาน Gross-up 5/95 อัตโนมัติ)
-- ════════════════════════════════════════════════════════════════════════

grant usage, create on schema public to rrs_command_owner;

alter table public.sc_wht_certificates
  add column if not exists condition_code text not null default '1';

alter table public.sc_wht_certificates
  drop constraint if exists sc_wht_certificates_condition_code_check;

alter table public.sc_wht_certificates
  add constraint sc_wht_certificates_condition_code_check
  check (condition_code in ('1', '2', '3', '4'));

create or replace function public.rrs_create_expense(p_actor uuid,p_tenant uuid,p_request text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a public.profiles%rowtype; result jsonb; expense_id bigint; entry_id bigint; payee uuid; cert text;
 business_date date; input_amt numeric; base numeric; vat numeric; gross numeric; tax numeric; vr numeric; wr numeric;
 category_key text; category_label text; title text; method text; withholding boolean; wht_cond text;
begin
 a:=rrs_private.service_actor(p_actor,p_tenant,array['admin','co_admin','super_admin']);
 result:=rrs_private.replay(p_tenant,p_actor,'expense',p_request,p_data);if result is not null then return result;end if;
 business_date:=(p_data->>'date')::date;
 if business_date is null or business_date::text is distinct from p_data->>'date' then raise exception 'วันที่ค่าใช้จ่ายไม่ถูกต้อง' using errcode='22023';end if;
 perform rrs_private.assert_open(p_tenant,business_date::text);
 input_amt:=rrs_private.money((p_data->>'amount')::numeric);
 if input_amt<=0 then raise exception 'จำนวนเงินต้องมากกว่า 0' using errcode='22023';end if;
 title:=btrim(p_data->>'title');method:=btrim(p_data->>'pay_method');
 if coalesce(length(title),0) not between 1 and 500 or coalesce(length(method),0) not between 1 and 100 then raise exception 'ชื่อรายการหรือช่องทางจ่ายไม่ถูกต้อง' using errcode='22023';end if;
 select key,short_label into category_key,category_label from public.sc_expense_categories where key=p_data->>'category_key' and is_active;
 if not found then raise exception 'หมวดค่าใช้จ่ายไม่พร้อมใช้งาน' using errcode='22023';end if;
 withholding:=coalesce((p_data->>'withhold')::boolean,false);
 vr:=coalesce((p_data->>'vat_rate')::numeric,0);wr:=coalesce((p_data->>'wht_rate')::numeric,0);
 wht_cond:=coalesce(nullif(p_data->>'wht_condition',''),'1');
 if vr not in (0,7) or wr not in (0,1,2,3,5) or wht_cond not in ('1','2','3','4')
    or (not withholding and (vr<>0 or wr<>0)) or (withholding and wr=0) then
  raise exception 'อัตราภาษีไม่ถูกต้อง' using errcode='22023';
 end if;

 if withholding and wht_cond = '2' and wr > 0 then
  -- ออกให้ตลอดไป (Gross-up): ผู้รับเงินได้ยอด input_amt เต็มจำนวน, ฐานบน 50 ทวิ = input_amt × 100 / (100 - wr)
  base:=round(input_amt * 100 / (100 - wr), 2);
  tax:=round(base - input_amt, 2);
 else
  base:=input_amt;
  tax:=round(base * wr / 100, 2);
 end if;
 vat:=round(base * vr / 100, 2);
 gross:=base + vat;
 if gross>=10000000 then raise exception 'ยอดรวมค่าใช้จ่ายต้องน้อยกว่า 10,000,000 บาท' using errcode='22023';end if;

 insert into public.sc_opex(tenant_id,month,category,name,amount,pay_method,recorded_by,key,last_updated)
 values(p_tenant,to_char(business_date,'MM/YYYY'),category_label,title,gross,method,a.display_name,'custom_'||p_request,now()) returning id into expense_id;
 insert into public.sc_expense_entries(tenant_id,entry_date,amount,category,title,pay_method,legacy_opex_id,created_by)
 values(p_tenant,business_date,gross,category_key,title,method,expense_id,p_actor) returning id into entry_id;
 if withholding and tax>0 then
  payee:=nullif(p_data->>'payee_id','')::uuid;
  if payee is not null then
   perform 1 from public.sc_wht_payees where id=payee and tenant_id=p_tenant and is_active;
   if not found then raise exception 'ไม่พบผู้รับเงินของกิจการนี้' using errcode='23514';end if;
  else
   if coalesce(p_data->>'payee_tax_id','') !~ '^[0-9]{13}$' or coalesce(length(btrim(p_data->>'payee_name')),0) not between 1 and 300 or coalesce(p_data->>'payee_kind','') not in ('person','juristic') or length(coalesce(p_data->>'payee_address',''))>2000 then raise exception 'ข้อมูลผู้รับเงินไม่ถูกต้อง' using errcode='22023';end if;
   insert into public.sc_wht_payees(tenant_id,kind,name,tax_id,address,is_active)
   values(p_tenant,p_data->>'payee_kind',btrim(p_data->>'payee_name'),p_data->>'payee_tax_id',p_data->>'payee_address',true)
   on conflict(tenant_id,tax_id) do update set kind=excluded.kind,name=excluded.name,address=excluded.address,is_active=true returning id into payee;
  end if;
  insert into public.sc_wht_certificates(tenant_id,payee_id,direction,form_type,income_type_code,income_type_label,certificate_number,payment_date,base_amount,vat_amount,gross_amount,wht_rate,tax_amount,net_payment,condition_code,legacy_opex_id,created_by)
  select p_tenant,payee,'payable',case kind when 'juristic' then 'PND53' else 'PND3' end,
   case category_key when 'building_rent' then '5' else '6' end,
   case category_key when 'building_rent' then 'ค่าเช่าอาคาร/อสังหาริมทรัพย์ (มาตรา 40(5))' else 'ค่าจ้างทำของ / ค่าบริการ (มาตรา 40(6))' end,
   '',business_date,base,vat,gross,wr,tax,gross-tax,wht_cond,expense_id,p_actor from public.sc_wht_payees where id=payee returning certificate_number into cert;
 end if;
 result:=jsonb_build_object('id',expense_id,'entry_id',entry_id,'certificate_number',cert,'certificateIssued',cert is not null,'replay',false);
 insert into public.sc_audit_logs(tenant_id,action,entity,entity_id,actor_id,actor_name,detail)
 values(p_tenant,'CREATE','expense',expense_id::text,p_actor,a.display_name,jsonb_build_object('request_id',p_request,'date',business_date,'amount',gross,'vat_amount',vat,'wht_amount',tax,'wht_condition',wht_cond,'net_payment',gross-tax,'entry_id',entry_id,'certificate_number',cert));
 insert into rrs_private.commands values(p_tenant,'expense',p_request,p_actor,p_data,result,now());return result;
end $$;

alter function public.rrs_create_expense(uuid,uuid,text,jsonb) owner to rrs_command_owner;
revoke all on function public.rrs_create_expense(uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.rrs_create_expense(uuid,uuid,text,jsonb) to service_role;

notify pgrst, 'reload schema';
revoke create on schema public from rrs_command_owner;
