-- ════════════════════════════════════════════════════════════════════════
--  0057_user_module_permissions.sql
--  Super Admin กำหนดสิทธิ์การเข้าถึงรายเมนู/โมดูลต่อผู้ใช้ (Standard RBAC Override)
--
--  หลักการความปลอดภัย (fail-closed + backward compatible):
--    • ผู้ใช้ที่ยังไม่มีแถวใน public.user_module_permissions จะใช้สิทธิ์เริ่มต้นตาม
--      Role (admin / co_admin / staff) เดิมทุกประการ ไม่กระทบผู้ใช้เดิม
--    • เมื่อ super_admin กำหนดแถวในตารางนี้ ระบบจะบังคับทั้งฝั่ง UI (ซ่อนเมนู/ปุ่ม)
--      และฝั่งเซิร์ฟเวอร์ (requireModuleView / requireModuleWrite ในทุกหน้าและ Server Action)
--    • ปิด INSERT/UPDATE/DELETE จาก public/anon/authenticated ทั้งหมด
--      เขียนได้เฉพาะ service_role ผ่าน Server Action ของ super_admin เท่านั้น
--    • มี constraint ป้องกัน can_write = true เมื่อ can_view = false
-- ════════════════════════════════════════════════════════════════════════

create table if not exists public.user_module_permissions (
  user_id    uuid not null references public.profiles(id) on delete cascade,
  module_key text not null check (module_key in (
    'dashboard','pos','invoicing','inventory','expenses','roster',
    'tax-filing','statistics','stock-out','stock-in','adjustments',
    'history','reports','items','users','audit','settings'
  )),
  can_view   boolean not null default true,
  can_write  boolean not null default false,
  granted_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (user_id, module_key),
  constraint chk_user_module_write_requires_view check (not can_write or can_view)
);

create index if not exists idx_user_module_permissions_user
  on public.user_module_permissions(user_id);

alter table public.user_module_permissions enable row level security;
revoke all on public.user_module_permissions from public, anon, authenticated;
grant select on public.user_module_permissions to authenticated;

drop policy if exists user_module_permissions_select on public.user_module_permissions;
create policy user_module_permissions_select
  on public.user_module_permissions
  for select
  to authenticated
  using (
    user_id = rrs_private.actor_uid()
    or public.inv_fn_current_role() = 'super_admin'
  );

notify pgrst, 'reload schema';
