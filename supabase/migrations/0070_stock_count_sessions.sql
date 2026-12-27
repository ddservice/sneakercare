-- ════════════════════════════════════════════════════════════════════════
--  0070_stock_count_sessions.sql
--  บันทึกประวัติรอบการตรวจนับสต๊อก (inv_stock_count_sessions)
--  แสดงวัน-เวลา-ชื่อผู้ตรวจนับล่าสุดบนหน้า /inventory และ /adjustments
--  พร้อมสรุปรายการที่ตรวจ/ตรงยอด/ปรับยอด สำหรับส่งออกให้สำนักงานบัญชีสิ้นปี
-- ════════════════════════════════════════════════════════════════════════

create table if not exists public.inv_stock_count_sessions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  branch_id uuid not null references public.inv_branches(id) on delete cascade,
  scope text not null default 'all' check (scope in ('all', 'consumable', 'custom')),
  total_items_checked integer not null check (total_items_checked > 0),
  matched_count integer not null default 0 check (matched_count >= 0),
  adjusted_count integer not null default 0 check (adjusted_count >= 0),
  pending_approval_count integer not null default 0 check (pending_approval_count >= 0),
  note text not null default '' check (length(note) <= 500),
  summary_items jsonb not null default '[]'::jsonb,
  performed_by uuid not null references public.profiles(id),
  performed_by_name text not null default '',
  counted_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists inv_stock_count_sessions_branch_counted_idx
  on public.inv_stock_count_sessions (tenant_id, branch_id, counted_at desc);

alter table public.inv_stock_count_sessions enable row level security;

revoke all on public.inv_stock_count_sessions from public, anon, authenticated;
grant select on public.inv_stock_count_sessions to authenticated;
grant all on public.inv_stock_count_sessions to service_role;

drop policy if exists inv_stock_count_sessions_select on public.inv_stock_count_sessions;
create policy inv_stock_count_sessions_select
  on public.inv_stock_count_sessions
  for select
  to authenticated
  using (public.fn_can_access_branch(branch_id));

notify pgrst, 'reload schema';
