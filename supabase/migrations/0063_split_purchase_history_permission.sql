-- ════════════════════════════════════════════════════════════════════════
--  0063_split_purchase_history_permission.sql
--  แยกสิทธิ์เมนู "ประวัติซื้อ / ต้นทุนรวม" ('purchase-history' -> /stock-in/prices)
--  ออกจาก "รับของเข้าคลัง" ('stock-in' -> /stock-in)
--  เพื่อให้ Super Admin กำหนดให้ผู้ใช้รับของเข้าคลังได้โดยไม่เห็นประวัติซื้อ/ต้นทุนรวม
-- ════════════════════════════════════════════════════════════════════════

do $$
declare
  v_conname text;
begin
  -- ถอด CHECK constraint เดิมบน module_key (ไม่ขึ้นกับชื่อ auto-generated)
  for v_conname in
    select c.conname
    from pg_constraint c
    where c.conrelid = 'public.user_module_permissions'::regclass
      and c.contype = 'c'
      and pg_get_constraintdef(c.oid) ~* 'module_key'
  loop
    execute format('alter table public.user_module_permissions drop constraint if exists %I', v_conname);
  end loop;

  alter table public.user_module_permissions
    add constraint chk_user_module_permissions_key check (module_key in (
      'dashboard','pos','invoicing','inventory','expenses','roster',
      'tax-filing','statistics','stock-out','stock-in','purchase-history',
      'adjustments','history','reports','items','users','audit','settings'
    ));

  -- รักษาความปลอดภัย fail-closed: ผู้ใช้ที่เดิมถูกซ่อน 'stock-in' ไว้ ให้ซ่อน 'purchase-history' ต่อเนื่องด้วย
  insert into public.user_module_permissions (user_id, module_key, can_view, can_write, granted_by)
  select user_id, 'purchase-history', false, false, granted_by
  from public.user_module_permissions
  where module_key = 'stock-in' and can_view = false
  on conflict (user_id, module_key) do nothing;
end $$;

notify pgrst, 'reload schema';
