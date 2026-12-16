-- ════════════════════════════════════════════════════════════════════════
--  0058_inventory_item_image_and_condition.sql
--  เพิ่มรูปภาพสินค้า (thumbnail URL) และสภาพสินค้า (มือหนึ่ง / มือสอง) ในคลังสินค้า
--  - image_url: ลิงก์ภาพ thumbnail (ย่อขนาดและเก็บใน Supabase Storage bucket shop-assets)
--  - item_condition: 'new' (มือหนึ่ง — ค่าเริ่มต้น) | 'used' (มือสอง)
--  - อัปเดต view public.items (security_invoker = on) โดยคงสิทธิ์และลำดับคอลัมน์เดิมครบถ้วน
-- ════════════════════════════════════════════════════════════════════════

do $$
declare
  target_table text;
  items_kind "char";
begin
  target_table := case
    when to_regclass('public.inv_items') is not null then 'inv_items'
    else 'items'
  end;

  execute format('alter table public.%I add column if not exists image_url text', target_table);
  execute format(
    'alter table public.%I add column if not exists item_condition text not null default ''new''',
    target_table
  );

  if not exists (
    select 1 from pg_constraint
    where conrelid = ('public.' || target_table)::regclass
      and conname = 'chk_inv_items_condition'
  ) then
    execute format(
      'alter table public.%I add constraint chk_inv_items_condition check (item_condition in (''new'', ''used''))',
      target_table
    );
  end if;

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
        item_condition
      from public.inv_items
    $v$;
  end if;
end $$;

notify pgrst, 'reload schema';
