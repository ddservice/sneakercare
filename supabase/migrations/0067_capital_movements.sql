-- ════════════════════════════════════════════════════════════════════════
--  0067_capital_movements.sql
--  สมุดเงินทุนและโอนเข้า-ออกบัญชีบริษัท (inv_capital_movements)
--  แยกหน้าแสดงผลอยู่ที่ /inventory/ledger (admin & super_admin เห็นได้)
--  และเชื่อมตัวเลขจริงเข้ากับ /admin/finance-plan (เฉพาะ super_admin)
-- ════════════════════════════════════════════════════════════════════════

create table if not exists public.inv_capital_movements (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  branch_id uuid not null references public.inv_branches(id) on delete cascade,
  movement_date date not null,
  direction text not null check (direction in ('in', 'out')),
  category text not null check (
    category in (
      'capital_in',
      'reimburse_partner',
      'intercompany_pay',
      'operating_pay',
      'other_in',
      'other_out'
    )
  ),
  counterparty text not null check (length(btrim(counterparty)) between 1 and 120),
  for_partner text null check (for_partner is null or length(btrim(for_partner)) between 1 and 80),
  amount numeric(14, 2) not null check (amount > 0 and amount < 100000000),
  title text not null check (length(btrim(title)) between 1 and 300),
  note text not null default '' check (length(note) <= 1000),
  slip_url text null check (
    slip_url is null or (length(slip_url) <= 500 and slip_url ~ '^https://')
  ),
  created_by uuid not null references public.profiles(id),
  created_by_name text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists inv_capital_movements_branch_date_idx
  on public.inv_capital_movements (tenant_id, branch_id, movement_date desc, created_at desc);

alter table public.inv_capital_movements enable row level security;

revoke all on public.inv_capital_movements from public, anon, authenticated;
grant select on public.inv_capital_movements to authenticated;
grant all on public.inv_capital_movements to service_role;

drop policy if exists inv_capital_movements_select on public.inv_capital_movements;
create policy inv_capital_movements_select
  on public.inv_capital_movements
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.profiles p
      where p.id = auth.uid()
        and p.is_active = true
        and (
          p.role = 'super_admin'
          or (
            p.role = 'admin'
            and public.fn_can_access_branch(inv_capital_movements.branch_id)
          )
        )
    )
  );

notify pgrst, 'reload schema';
