-- ════════════════════════════════════════════════════════════════════════
--  0064_payer_tracking.sql
--  เพิ่มระบบระบุ "ผู้จ่าย (paid_by)" สำหรับรายการต้นทุน/คลังสินค้า/ประวัติซื้อ/ค่าใช้จ่าย
--  เพื่อแยกสรุปยอดว่าหุ้นส่วนหรือบัญชีไหนเป็นผู้สำรองจ่ายในแต่ละรายการ
--  พร้อมกำหนดค่าเริ่มต้นผู้จ่าย = 'เอ็ม' สำหรับรายการที่มีอยู่แล้วของสาขาวัดกู่เต้า
-- ════════════════════════════════════════════════════════════════════════

grant usage, create on schema public to inv_purchase_owner;

-- ── 1. เพิ่มคอลัมน์ paid_by บน inv_items (และ view public.items), inv_purchase_receipts, sc_expense_entries ──
do $$
declare
  target_table text;
  items_kind "char";
begin
  target_table := case
    when to_regclass('public.inv_items') is not null then 'inv_items'
    else 'items'
  end;

  execute format('alter table public.%I add column if not exists paid_by text', target_table);

  select c.relkind into items_kind
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relname = 'items';

  if items_kind = 'v' and target_table = 'inv_items' then
    execute $v$
      create or replace view public.items
      with (security_invoker = on)
      as
      select
        id,
        sku,
        name,
        item_type,
        category,
        base_unit,
        purchase_unit,
        purchase_unit_qty,
        default_min_stock_level,
        is_active,
        created_at,
        updated_at,
        tenant_id,
        image_url,
        item_condition,
        paid_by
      from public.inv_items
    $v$;
  end if;
end $$;

alter table public.inv_purchase_receipts
  add column if not exists paid_by text;

do $$
begin
  if to_regclass('public.sc_expense_entries') is not null then
    alter table public.sc_expense_entries add column if not exists paid_by text;
  end if;
end $$;

-- ── 2. อัปเดต inv_fn_receive_purchase ให้รองรับช่อง paid_by (optional, สูงสุด 80 ตัวอักษร) ──
create or replace function public.inv_fn_receive_purchase(p_branch_id uuid, p_request_id uuid, p_data jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  t uuid; existing public.inv_purchase_receipts%rowtype; i public.items%rowtype;
  v_item_id uuid; txn_id uuid; receipt_id uuid;
  qty numeric; pack numeric; amount numeric; shipping numeric; discount numeric; paid numeric; base_qty numeric;
  supplier text; bought date; unit text; note text; payer text; min_stock numeric;
begin
  t := public.inv_fn_purchase_actor(p_branch_id);
  if p_request_id is null or p_data is null or jsonb_typeof(p_data) <> 'object' then
    raise exception 'ข้อมูลการซื้อหรือคีย์กันซ้ำไม่ถูกต้อง' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_object_keys(p_data) k where k not in (
    'item_id','new_item_name','new_item_category','new_item_unit','new_min_stock','supplier_name','purchase_date',
    'purchase_unit','purchase_qty','units_per_pack','goods_amount','shipping_amount','discount_amount','reference_note','paid_by'
  )) then raise exception 'พบช่องข้อมูลที่ไม่รองรับ' using errcode = '22023'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(t::text || p_request_id::text, 47));
  select * into existing from public.inv_purchase_receipts where tenant_id = t and request_id = p_request_id;
  if found then
    if existing.payload is distinct from p_data or existing.branch_id <> p_branch_id or existing.performed_by <> public.inv_fn_purchase_uid() then
      raise exception 'คีย์เดิมแต่ข้อมูลเปลี่ยน กรุณาเริ่มรายการใหม่' using errcode = '23514';
    end if;
    return existing.id;
  end if;
  supplier := btrim(p_data->>'supplier_name');
  unit := btrim(p_data->>'purchase_unit');
  note := coalesce(btrim(p_data->>'reference_note'), '');
  payer := nullif(btrim(coalesce(p_data->>'paid_by', '')), '');
  bought := (p_data->>'purchase_date')::date;
  qty := (p_data->>'purchase_qty')::numeric;
  pack := (p_data->>'units_per_pack')::numeric;
  amount := (p_data->>'goods_amount')::numeric;
  shipping := (p_data->>'shipping_amount')::numeric;
  discount := (p_data->>'discount_amount')::numeric;
  paid := amount + shipping - discount;
  base_qty := qty * pack;
  if supplier is null or length(supplier) not between 1 and 160 or unit is null or length(unit) not between 1 and 30
    or bought is null or bought > (now() at time zone 'Asia/Bangkok')::date
    or qty is null or pack is null or amount is null or shipping is null or discount is null
    or qty::text in ('NaN','Infinity','-Infinity') or pack::text in ('NaN','Infinity','-Infinity')
    or amount::text in ('NaN','Infinity','-Infinity') or shipping::text in ('NaN','Infinity','-Infinity')
    or discount::text in ('NaN','Infinity','-Infinity')
    or qty < 0.001 or pack < 0.001 or pack > 999999999 or qty <> round(qty,3) or pack <> round(pack,3) or base_qty > 999999999 or base_qty <> round(base_qty, 3)
    or amount < 0 or shipping < 0 or discount < 0 or paid < 0 or paid > 999999999
    or amount <> round(amount,2) or shipping <> round(shipping,2) or discount <> round(discount,2)
    or length(note) > 500 or (payer is not null and length(payer) > 80) then
    raise exception 'กรุณาตรวจร้านค้า วันที่ จำนวน และยอดเงิน (ทศนิยมไม่เกิน 2 ตำแหน่ง)' using errcode = '22023';
  end if;
  if paid / base_qty > 9999999999 then raise exception 'ต้นทุนต่อหน่วยสูงเกินขอบเขตคลัง' using errcode = '22023'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(public.inv_fn_purchase_uid()::text, 48));
  if (select count(*) from public.inv_purchase_receipts where performed_by = public.inv_fn_purchase_uid() and created_at > now() - interval '1 minute') >= 30 then
    raise exception 'บันทึกถี่เกินไป กรุณารอสักครู่';
  end if;
  v_item_id := nullif(p_data->>'item_id','')::uuid;
  if v_item_id is null then
    min_stock := (p_data->>'new_min_stock')::numeric;
    if length(btrim(coalesce(p_data->>'new_item_name',''))) not between 1 and 160
      or length(btrim(coalesce(p_data->>'new_item_unit',''))) not between 1 and 30
      or length(btrim(coalesce(p_data->>'new_item_category',''))) not between 1 and 80
      or min_stock is null or min_stock::text in ('NaN','Infinity','-Infinity') or min_stock < 0 or min_stock > 999999999 then
      raise exception 'ชื่อสินค้า หน่วยฐาน หมวดหมู่ หรือจุดสั่งซื้อไม่ถูกต้อง' using errcode = '22023';
    end if;
    insert into public.items(name,category,base_unit,purchase_unit,purchase_unit_qty,item_type,default_min_stock_level,tenant_id,is_active,paid_by)
      values (btrim(p_data->>'new_item_name'),btrim(p_data->>'new_item_category'),btrim(p_data->>'new_item_unit'),unit,pack,'consumable',min_stock,t,true,payer)
      returning id into v_item_id;
  end if;
  select * into i from public.items where id = v_item_id and tenant_id = t and is_active;
  if not found then raise exception 'ไม่พบสินค้าที่ใช้งานได้ในกิจการนี้' using errcode = '42501'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_branch_id::text || v_item_id::text, 49));
  insert into public.stock_transactions(item_id,branch_id,tenant_id,txn_type,status,quantity_delta,unit_cost_snapshot,reference_type,reference_note,performed_by)
    values (v_item_id,p_branch_id,t,'stock_in','approved',base_qty,paid/base_qty,'purchase',
      supplier || ' | ซื้อ ' || bought::text || ' | ' || qty::text || ' ' || unit || ' × ' || pack::text || ' ' || i.base_unit || ' | ' || note,public.inv_fn_purchase_uid())
    returning id into txn_id;
  insert into public.inv_purchase_receipts(tenant_id,branch_id,item_id,stock_transaction_id,request_id,payload,purchase_date,supplier_name,
    item_name,base_unit,purchase_unit,pack_count,units_per_pack,base_quantity,goods_amount,shipping_amount,discount_amount,paid_amount,reference_note,paid_by,performed_by)
    values (t,p_branch_id,v_item_id,txn_id,p_request_id,p_data,bought,supplier,i.name,i.base_unit,unit,qty,pack,base_qty,amount,shipping,discount,paid,note,payer,public.inv_fn_purchase_uid())
    returning id into receipt_id;
  return receipt_id;
end $$;

-- ── 3. อัปเดต inv_fn_update_purchase_receipt ให้ Super Admin แก้ไขช่อง paid_by ได้ ──
create or replace function public.inv_fn_update_purchase_receipt(p_receipt_id uuid, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor public.profiles%rowtype;
  existing public.inv_purchase_receipts%rowtype;
  updated public.inv_purchase_receipts%rowtype;
  i public.items%rowtype;
  v_supplier text;
  v_unit text;
  v_note text;
  v_payer text;
  v_bought date;
  v_qty numeric;
  v_pack numeric;
  v_amount numeric;
  v_shipping numeric;
  v_discount numeric;
  v_paid numeric;
  v_base_qty numeric;
  v_old_qty numeric;
  v_old_cost numeric;
  v_next_qty numeric;
  v_next_val numeric;
  v_next_cost numeric;
begin
  select * into actor from public.profiles where id = public.inv_fn_purchase_uid() and coalesce(is_active, true);
  if not found or replace(coalesce(actor.role::text, ''), '-', '_') <> 'super_admin' then
    raise exception 'เฉพาะ Super Admin เท่านั้นที่แก้ไขประวัติการซื้อได้' using errcode = '42501';
  end if;

  if p_receipt_id is null or p_data is null or jsonb_typeof(p_data) <> 'object' then
    raise exception 'ข้อมูลประวัติการซื้อไม่ถูกต้อง' using errcode = '22023';
  end if;

  if exists (
    select 1 from jsonb_object_keys(p_data) k
    where k not in (
      'supplier_name','purchase_date','purchase_unit','pack_count','units_per_pack',
      'goods_amount','shipping_amount','discount_amount','reference_note','paid_by'
    )
  ) then
    raise exception 'พบช่องข้อมูลที่ไม่รองรับ' using errcode = '22023';
  end if;

  select * into existing from public.inv_purchase_receipts where id = p_receipt_id for update;
  if not found then
    raise exception 'ไม่พบรายการซื้อที่ต้องการแก้ไข' using errcode = 'P0002';
  end if;

  v_supplier := btrim(coalesce(p_data->>'supplier_name', existing.supplier_name));
  v_unit := btrim(coalesce(p_data->>'purchase_unit', existing.purchase_unit));
  v_note := coalesce(btrim(p_data->>'reference_note'), existing.reference_note, '');
  if p_data ? 'paid_by' then
    v_payer := nullif(btrim(coalesce(p_data->>'paid_by', '')), '');
  else
    v_payer := existing.paid_by;
  end if;
  v_bought := coalesce(nullif(p_data->>'purchase_date', '')::date, existing.purchase_date);
  v_qty := coalesce(nullif(p_data->>'pack_count', '')::numeric, existing.pack_count);
  v_pack := coalesce(nullif(p_data->>'units_per_pack', '')::numeric, existing.units_per_pack);
  v_amount := coalesce(nullif(p_data->>'goods_amount', '')::numeric, existing.goods_amount);
  v_shipping := coalesce(nullif(p_data->>'shipping_amount', '')::numeric, existing.shipping_amount);
  v_discount := coalesce(nullif(p_data->>'discount_amount', '')::numeric, existing.discount_amount);
  v_paid := v_amount + v_shipping - v_discount;
  v_base_qty := v_qty * v_pack;

  if v_supplier is null or length(v_supplier) not between 1 and 160
    or v_unit is null or length(v_unit) not between 1 and 30
    or v_bought is null or v_bought > (now() at time zone 'Asia/Bangkok')::date
    or v_qty is null or v_pack is null or v_amount is null or v_shipping is null or v_discount is null
    or v_qty::text in ('NaN','Infinity','-Infinity') or v_pack::text in ('NaN','Infinity','-Infinity')
    or v_amount::text in ('NaN','Infinity','-Infinity') or v_shipping::text in ('NaN','Infinity','-Infinity')
    or v_discount::text in ('NaN','Infinity','-Infinity')
    or v_qty < 0.001 or v_pack < 0.001 or v_pack > 999999999
    or v_qty <> round(v_qty, 3) or v_pack <> round(v_pack, 3)
    or v_base_qty > 999999999 or v_base_qty <> round(v_base_qty, 3)
    or v_amount < 0 or v_shipping < 0 or v_discount < 0 or v_paid < 0 or v_paid > 999999999
    or v_amount <> round(v_amount, 2) or v_shipping <> round(v_shipping, 2) or v_discount <> round(v_discount, 2)
    or length(v_note) > 500 or (v_payer is not null and length(v_payer) > 80) then
    raise exception 'กรุณาตรวจร้านค้า วันที่ จำนวน และยอดเงิน (ทศนิยมไม่เกิน 2 ตำแหน่ง)' using errcode = '22023';
  end if;

  if v_paid / v_base_qty > 9999999999 then
    raise exception 'ต้นทุนต่อหน่วยสูงเกินขอบเขตคลัง' using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(existing.branch_id::text || existing.item_id::text, 49));
  select * into i from public.items where id = existing.item_id;

  perform set_config('rrs.purchase_admin_override', '1', true);
  update public.inv_purchase_receipts
  set
    purchase_date = v_bought,
    supplier_name = v_supplier,
    item_name = coalesce(i.name, existing.item_name),
    base_unit = coalesce(i.base_unit, existing.base_unit),
    purchase_unit = v_unit,
    pack_count = v_qty,
    units_per_pack = v_pack,
    base_quantity = v_base_qty,
    goods_amount = v_amount,
    shipping_amount = v_shipping,
    discount_amount = v_discount,
    paid_amount = v_paid,
    reference_note = v_note,
    paid_by = v_payer
  where id = p_receipt_id
  returning * into updated;

  select current_qty, avg_unit_cost into v_old_qty, v_old_cost
  from public.item_stock
  where item_id = existing.item_id and branch_id = existing.branch_id
  for update;

  if found then
    v_next_qty := greatest(0, v_old_qty + (v_base_qty - existing.base_quantity));
    v_next_val := greatest(0, (v_old_qty * v_old_cost) + (v_paid - existing.paid_amount));
    if v_next_qty > 0 then
      v_next_cost := round(v_next_val / v_next_qty, 4);
    else
      v_next_cost := round(v_paid / v_base_qty, 4);
    end if;

    update public.item_stock
    set
      current_qty = v_next_qty,
      avg_unit_cost = v_next_cost,
      updated_at = now()
    where item_id = existing.item_id and branch_id = existing.branch_id;
  end if;

  return (to_jsonb(updated) - 'payload' - 'request_id' - 'performed_by' - 'tenant_id')
    || jsonb_build_object(
      'item_sku', i.sku,
      'item_category', i.category,
      'item_type', i.item_type::text
    );
end $$;

alter function public.inv_fn_receive_purchase(uuid, uuid, jsonb) owner to inv_purchase_owner;
alter function public.inv_fn_update_purchase_receipt(uuid, jsonb) owner to inv_purchase_owner;
revoke all on function public.inv_fn_receive_purchase(uuid, uuid, jsonb) from public, anon, authenticated;
revoke all on function public.inv_fn_update_purchase_receipt(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.inv_fn_receive_purchase(uuid, uuid, jsonb) to authenticated;
grant execute on function public.inv_fn_update_purchase_receipt(uuid, jsonb) to authenticated;

-- ── 4. ตั้งผู้จ่ายเริ่มต้นเป็น 'เอ็ม' สำหรับรายการทั้งหมดของสาขาวัดกู่เต้า ──
do $$
declare
  v_wat_kutao uuid := 'ec284c55-a8c8-4d31-9d93-a2c1dfb73b19';
  target_table text;
begin
  if exists (select 1 from public.tenants where id = v_wat_kutao) then
    target_table := case
      when to_regclass('public.inv_items') is not null then 'inv_items'
      else 'items'
    end;
    execute format(
      'update public.%I set paid_by = U&''\0E40\0E2D\0E47\0E21'' where tenant_id = $1 and paid_by is null',
      target_table
    ) using v_wat_kutao;

    perform set_config('rrs.purchase_admin_override', '1', true);
    update public.inv_purchase_receipts
    set paid_by = U&'\0E40\0E2D\0E47\0E21'
    where tenant_id = v_wat_kutao and paid_by is null;
    perform set_config('rrs.purchase_admin_override', '0', true);
  end if;
end $$;

notify pgrst, 'reload schema';
revoke create on schema public from inv_purchase_owner;
