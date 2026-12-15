-- ════════════════════════════════════════════════════════════════════════
--  0056_purchase_management_and_branch_access.sql
--  1. ผูก inv_fn_purchase_actor เข้ากับสิทธิ์รายสาขาของ 0055 (user_branch_access)
--  2. เปลี่ยน unique SKU ของสินค้าจากทั้งระบบเป็นเฉพาะต่อกิจการ (tenant_id, sku)
--  3. เพิ่ม item_sku / item_category / item_type ใน inv_fn_purchase_history
--  4. เพิ่ม RPC ให้ Super Admin แก้ไข/ลบประวัติการซื้อได้อย่างปลอดภัยพร้อมปรับยอดสต๊อก
--     ต้นทุนเฉลี่ย และบันทึก Audit Log ครบถ้วน (ยังคงล็อก UPDATE/DELETE ตรงบนตารางไว้เช่นเดิม)
-- ════════════════════════════════════════════════════════════════════════

grant usage on schema public to inv_purchase_owner;
grant create on schema public to inv_purchase_owner;

-- ── 1. Per-tenant SKU uniqueness (เพื่อให้หลายสาขา/กิจการใช้รหัสเช่น STK-001 ได้ไม่ชนกัน) ──
do $$ declare target text; begin
  target := case when to_regclass('public.inv_items') is not null then 'inv_items' else 'items' end;
  execute format('alter table public.%I drop constraint if exists inv_items_sku_key', target);
  execute format('alter table public.%I drop constraint if exists items_sku_key', target);
  execute format(
    'create unique index if not exists inv_items_tenant_sku_uidx on public.%I (tenant_id, lower(btrim(sku))) where sku is not null and btrim(sku) <> ''''',
    target
  );
end $$;

-- ── 2. สิทธิ์ขั้นต่ำให้ inv_purchase_owner อ่านสิทธิ์สาขาและอัปเดต inv_item_stock เมื่อ Super Admin แก้ไขบิลซื้อ ──
do $$ declare stock_target text; begin
  if to_regprocedure('public.fn_user_can_access_branch(uuid,uuid)') is not null then
    grant execute on function public.fn_user_can_access_branch(uuid, uuid) to inv_purchase_owner;
  end if;
  stock_target := case when to_regclass('public.inv_item_stock') is not null then 'inv_item_stock' else 'item_stock' end;
  execute format('grant select, update on public.%I to inv_purchase_owner', stock_target);
  execute format('grant select, update on public.item_stock to inv_purchase_owner');
  execute format('drop policy if exists inv_purchase_owner_read on public.%I', stock_target);
  execute format('create policy inv_purchase_owner_read on public.%I for select to inv_purchase_owner using (true)', stock_target);
  execute format('drop policy if exists inv_purchase_owner_update on public.%I', stock_target);
  execute format('create policy inv_purchase_owner_update on public.%I for update to inv_purchase_owner using (true) with check (true)', stock_target);
end $$;

-- ── 3. อัปเดต inv_fn_purchase_actor ให้เคารพสิทธิ์รายสาขาจาก 0055 ──
create or replace function public.inv_fn_purchase_actor(p_branch_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  actor public.profiles%rowtype;
  t uuid;
  role_norm text;
  can_access boolean;
begin
  select * into actor from public.profiles where id = public.inv_fn_purchase_uid() and coalesce(is_active, true);
  role_norm := replace(coalesce(actor.role::text, ''), '-', '_');
  if not found or role_norm not in ('admin', 'co_admin', 'super_admin') then
    raise exception 'ไม่มีสิทธิ์ดูหรือบันทึกต้นทุนซื้อ' using errcode = '42501';
  end if;

  select tenant_id into t from public.branches where id = p_branch_id and coalesce(is_active, true);
  if t is null then
    raise exception 'ไม่มีสิทธิ์ทำรายการของสาขานี้' using errcode = '42501';
  end if;

  if to_regprocedure('public.fn_user_can_access_branch(uuid,uuid)') is not null then
    can_access := public.fn_user_can_access_branch(actor.id, p_branch_id);
  else
    can_access := (
      role_norm = 'super_admin'
      or (role_norm = 'admin' and t is not distinct from actor.tenant_id)
      or (role_norm = 'co_admin' and t is not distinct from actor.tenant_id and p_branch_id is not distinct from actor.branch_id)
    );
  end if;

  if not coalesce(can_access, false) then
    raise exception 'ไม่มีสิทธิ์ทำรายการของสาขานี้' using errcode = '42501';
  end if;

  return t;
end $$;

-- ── 4. เพิ่ม SKU / หมวดหมู่ / ประเภทสินค้า ใน inv_fn_purchase_history ──
create or replace function public.inv_fn_purchase_history(p_branch_id uuid, p_from date, p_to date)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform public.inv_fn_purchase_actor(p_branch_id);
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 366 then
    raise exception 'เลือกช่วงวันที่ไม่เกิน 1 ปี' using errcode = '22023';
  end if;
  return coalesce((
    select jsonb_agg(
      (to_jsonb(r) - 'payload' - 'request_id' - 'performed_by' - 'tenant_id')
      || jsonb_build_object(
        'item_sku', r.item_sku,
        'item_category', r.item_category,
        'item_type', r.item_type
      )
    )
    from (
      select
        pr.*,
        i.sku as item_sku,
        i.category as item_category,
        i.item_type::text as item_type
      from public.inv_purchase_receipts pr
      left join public.items i on i.id = pr.item_id
      where pr.branch_id = p_branch_id
        and pr.purchase_date between p_from and p_to
      order by pr.purchase_date desc, pr.created_at desc, pr.id desc
      limit 5001
    ) r
  ), '[]'::jsonb);
end $$;

-- ── 5. คงกฎห้ามแก้ไข/ลบตรงบนตาราง แต่เปิดช่อง audited override เฉพาะภายใน RPC ของ Super Admin ──
create or replace function public.inv_fn_immutable_purchase()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_setting('rrs.purchase_admin_override', true) = '1' then
    if tg_op = 'DELETE' then
      return old;
    end if;
    return new;
  end if;
  raise exception 'ประวัติการซื้อแก้ไขหรือลบไม่ได้';
end $$;

do $$ declare audit_fn text; begin
  audit_fn := case
    when to_regprocedure('public.inv_fn_write_audit_log()') is not null then 'inv_fn_write_audit_log'
    when to_regprocedure('public.fn_write_audit_log()') is not null then 'fn_write_audit_log'
  end;
  if audit_fn is null then raise exception 'Missing inventory audit function'; end if;
  drop trigger if exists inv_purchase_receipts_audit_mut on public.inv_purchase_receipts;
  execute format(
    'create trigger inv_purchase_receipts_audit_mut after update or delete on public.inv_purchase_receipts for each row execute function public.%I()',
    audit_fn
  );
end $$;

-- ── 6. Super Admin RPC: แก้ไขประวัติการซื้อพร้อมปรับสต๊อกและต้นทุนเฉลี่ยอัตโนมัติ ──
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
      'goods_amount','shipping_amount','discount_amount','reference_note'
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
    or length(v_note) > 500 then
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
    reference_note = v_note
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

-- ── 7. Super Admin RPC: ลบประวัติการซื้อพร้อมปรับสต๊อกและต้นทุนเฉลี่ยกลับอัตโนมัติ ──
create or replace function public.inv_fn_delete_purchase_receipt(p_receipt_id uuid, p_reason text default '')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor public.profiles%rowtype;
  existing public.inv_purchase_receipts%rowtype;
  v_old_qty numeric;
  v_old_cost numeric;
  v_next_qty numeric := 0;
  v_next_val numeric := 0;
  v_next_cost numeric := 0;
begin
  select * into actor from public.profiles where id = public.inv_fn_purchase_uid() and coalesce(is_active, true);
  if not found or replace(coalesce(actor.role::text, ''), '-', '_') <> 'super_admin' then
    raise exception 'เฉพาะ Super Admin เท่านั้นที่ลบประวัติการซื้อได้' using errcode = '42501';
  end if;

  if p_receipt_id is null then
    raise exception 'ไม่พบรหัสรายการซื้อ' using errcode = '22023';
  end if;

  select * into existing from public.inv_purchase_receipts where id = p_receipt_id for update;
  if not found then
    raise exception 'ไม่พบรายการซื้อที่ต้องการลบ' using errcode = 'P0002';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(existing.branch_id::text || existing.item_id::text, 49));

  perform set_config('rrs.purchase_admin_override', '1', true);
  delete from public.inv_purchase_receipts where id = p_receipt_id;

  select current_qty, avg_unit_cost into v_old_qty, v_old_cost
  from public.item_stock
  where item_id = existing.item_id and branch_id = existing.branch_id
  for update;

  if found then
    v_next_qty := greatest(0, v_old_qty - existing.base_quantity);
    v_next_val := greatest(0, (v_old_qty * v_old_cost) - existing.paid_amount);
    if v_next_qty > 0 then
      v_next_cost := round(v_next_val / v_next_qty, 4);
    else
      v_next_cost := 0;
    end if;

    update public.item_stock
    set
      current_qty = v_next_qty,
      avg_unit_cost = v_next_cost,
      updated_at = now()
    where item_id = existing.item_id and branch_id = existing.branch_id;
  end if;

  return jsonb_build_object(
    'deleted_id', existing.id,
    'item_id', existing.item_id,
    'branch_id', existing.branch_id,
    'new_qty', v_next_qty,
    'new_avg_cost', v_next_cost
  );
end $$;

alter function public.inv_fn_purchase_actor(uuid) owner to inv_purchase_owner;
alter function public.inv_fn_purchase_history(uuid, date, date) owner to inv_purchase_owner;
alter function public.inv_fn_update_purchase_receipt(uuid, jsonb) owner to inv_purchase_owner;
alter function public.inv_fn_delete_purchase_receipt(uuid, text) owner to inv_purchase_owner;

revoke all on function public.inv_fn_purchase_actor(uuid) from public, anon, authenticated;
revoke all on function public.inv_fn_purchase_history(uuid, date, date) from public, anon, authenticated;
revoke all on function public.inv_fn_update_purchase_receipt(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.inv_fn_delete_purchase_receipt(uuid, text) from public, anon, authenticated;
revoke all on function public.inv_fn_immutable_purchase() from public, anon, authenticated;

grant execute on function public.inv_fn_purchase_history(uuid, date, date) to authenticated;
grant execute on function public.inv_fn_update_purchase_receipt(uuid, jsonb) to authenticated;
grant execute on function public.inv_fn_delete_purchase_receipt(uuid, text) to authenticated;

notify pgrst, 'reload schema';
revoke create on schema public from inv_purchase_owner;
