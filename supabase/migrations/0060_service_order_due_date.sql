-- ════════════════════════════════════════════════════════════════════════
--  0060_service_order_due_date.sql
--  เพิ่มคอลัมน์วันนัดรับงาน (due_date) บน public.service_orders
--  ใช้จัดลำดับความเร่งด่วนคิวงานช่าง (แดง ≤ 1 วัน · เหลือง 2 วัน · เขียว ≥ 3 วัน)
--  และแสดงกำหนดรับโดยประมาณบนใบเสร็จ 58mm / A4 และหน้าติดตามงาน /track/[token]
-- ════════════════════════════════════════════════════════════════════════

alter table public.service_orders
  add column if not exists due_date date;

create index if not exists service_orders_tenant_status_due_idx
  on public.service_orders (tenant_id, status, due_date);

notify pgrst, 'reload schema';
