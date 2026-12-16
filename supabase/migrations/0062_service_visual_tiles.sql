-- ════════════════════════════════════════════════════════════════════════
--  0062_service_visual_tiles.sql
--  เพิ่มความสามารถตกแต่งปุ่มบริการหน้า POS แบบมาตรฐานสากล (Hybrid POS Tile)
--  - image_url : รูปตัวอย่างบริการแบบย่อ (เก็บใน Storage bucket shop-assets)
--  - badge_text: ตัวย่อบนปุ่มเมื่อยังไม่มีรูป เช่น S, M, L, XL, ด่วน (null = ระบบเดาอัตโนมัติ)
--  - color_key : โทนสีสุภาพประจำปุ่ม (8 สี POS — null = สีตามหมวด/ขนาดอัตโนมัติ)
--  - sort_order: ลำดับการแสดงผลบนหน้า POS (ให้ S → M → L → XL เรียงตรงตำแหน่งเสมอ)
-- ════════════════════════════════════════════════════════════════════════

alter table public.services
  add column if not exists image_url text,
  add column if not exists badge_text text,
  add column if not exists color_key text,
  add column if not exists sort_order integer not null default 100;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.services'::regclass
      and conname = 'chk_services_color_key'
  ) then
    alter table public.services
      add constraint chk_services_color_key
      check (
        color_key is null
        or color_key in ('forest', 'emerald', 'amber', 'terracotta', 'navy', 'plum', 'slate', 'stone')
      );
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.services'::regclass
      and conname = 'chk_services_badge_len'
  ) then
    alter table public.services
      add constraint chk_services_badge_len
      check (badge_text is null or char_length(badge_text) <= 8);
  end if;
end $$;

-- จัดลำดับเริ่มต้นให้แพ็กเกจมาตรฐาน S → M → L → XL และหมวดหลักเรียงเป็นระเบียบทันที
update public.services
set sort_order = case
  when lower(code) in ('pkg_s', 's') or name ~* '(package|size|ขนาด)\s*s([^a-z]|$)' then 10
  when lower(code) in ('pkg_m', 'm') or name ~* '(package|size|ขนาด)\s*m([^a-z]|$)' then 20
  when lower(code) in ('pkg_l', 'l') or name ~* '(package|size|ขนาด)\s*l([^a-z]|$)' then 30
  when lower(code) in ('pkg_xl', 'xl') or name ~* '(package|size|ขนาด)\s*xl([^a-z]|$)' then 40
  when category = 'shoe_spa' then 45
  when category = 'bag_spa' then 50
  when category = 'bag_repair' then 60
  when category = 'hat_care' then 70
  when category = 'brandname' then 80
  when category in ('addon', 'treatment', 'repair') then 90
  else sort_order
end
where sort_order = 100;

create index if not exists idx_services_tenant_sort
  on public.services (tenant_id, sort_order, name);

notify pgrst, 'reload schema';
