-- ════════════════════════════════════════════════════════════════════════
--  0059_service_order_photos_and_tracking.sql
--  เพิ่มรูปภาพก่อนทำ / หลังทำ และลิงก์ติดตามสถานะงานสำหรับลูกค้า (public_token)
--  - public_token: UUID แบบสุ่มเดาไม่ได้ สำหรับเปิดหน้า /track/[token] แบบสาธารณะ
--  - before_photos: JSONB array ของ URL รูปภาพก่อนทำ (เก็บใน Supabase Storage shop-assets)
--  - after_photos: JSONB array ของ URL รูปภาพหลังทำ
-- ════════════════════════════════════════════════════════════════════════

alter table public.service_orders
  add column if not exists public_token uuid not null default gen_random_uuid();

alter table public.service_orders
  add column if not exists before_photos jsonb not null default '[]'::jsonb;

alter table public.service_orders
  add column if not exists after_photos jsonb not null default '[]'::jsonb;

create unique index if not exists service_orders_public_token_uidx
  on public.service_orders (public_token);

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.service_orders'::regclass
      and conname = 'chk_service_orders_before_photos'
  ) then
    alter table public.service_orders
      add constraint chk_service_orders_before_photos
      check (jsonb_typeof(before_photos) = 'array');
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.service_orders'::regclass
      and conname = 'chk_service_orders_after_photos'
  ) then
    alter table public.service_orders
      add constraint chk_service_orders_after_photos
      check (jsonb_typeof(after_photos) = 'array');
  end if;
end $$;

notify pgrst, 'reload schema';
