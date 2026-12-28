-- ════════════════════════════════════════════════════════════════════════
--  0072_slip_verification_and_formula_stockouts.sql
--  1) sc_verified_slips: บันทึกสลิปโอนเงินที่ผ่านการตรวจจาก SlipOK / EasySlip
--     พร้อม UNIQUE(tenant_id, trans_ref) กันสลิปซ้ำ/สลิปวนใช้ 100%
--  2) inv_formula_stockout_runs: บันทึกการตัดเบิกวัสดุตามสูตรยอดซัก (กันตัดซ้ำวันเดิม)
-- ════════════════════════════════════════════════════════════════════════

-- ── 1) sc_verified_slips ─────────────────────────────────────────────────
create table if not exists public.sc_verified_slips (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  branch_id uuid not null references public.inv_branches(id) on delete cascade,
  provider text not null check (provider in ('slipok', 'easyslip')),
  trans_ref text not null check (length(btrim(trans_ref)) between 4 and 120),
  amount numeric(12,2) not null check (amount > 0),
  expected_amount numeric(12,2) null,
  sending_bank text null,
  receiving_bank text null,
  sender_name text null,
  receiver_name text null,
  receiver_account text null,
  trans_date text null,
  trans_time text null,
  order_id uuid null references public.service_orders(id) on delete set null,
  verified_by uuid null references public.profiles(id),
  verified_by_name text not null default '',
  raw_summary jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create unique index if not exists sc_verified_slips_tenant_ref_uidx
  on public.sc_verified_slips (tenant_id, trans_ref);

create index if not exists sc_verified_slips_branch_created_idx
  on public.sc_verified_slips (tenant_id, branch_id, created_at desc);

alter table public.sc_verified_slips enable row level security;
revoke all on public.sc_verified_slips from public, anon, authenticated;
grant select on public.sc_verified_slips to authenticated;
grant all on public.sc_verified_slips to service_role;

drop policy if exists sc_verified_slips_select on public.sc_verified_slips;
create policy sc_verified_slips_select on public.sc_verified_slips
  for select to authenticated
  using (public.fn_can_access_branch(branch_id));

-- ── 2) inv_formula_stockout_runs ─────────────────────────────────────────
create table if not exists public.inv_formula_stockout_runs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  branch_id uuid not null references public.inv_branches(id) on delete cascade,
  from_date date not null,
  to_date date not null,
  orders_count integer not null default 0 check (orders_count >= 0),
  items_count integer not null default 0 check (items_count >= 0),
  total_qty numeric(12,4) not null default 0,
  lines jsonb not null default '[]'::jsonb,
  note text not null default '',
  performed_by uuid not null references public.profiles(id),
  performed_by_name text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists inv_formula_stockout_runs_branch_date_idx
  on public.inv_formula_stockout_runs (tenant_id, branch_id, to_date desc, created_at desc);

alter table public.inv_formula_stockout_runs enable row level security;
revoke all on public.inv_formula_stockout_runs from public, anon, authenticated;
grant select on public.inv_formula_stockout_runs to authenticated;
grant all on public.inv_formula_stockout_runs to service_role;

drop policy if exists inv_formula_stockout_runs_select on public.inv_formula_stockout_runs;
create policy inv_formula_stockout_runs_select on public.inv_formula_stockout_runs
  for select to authenticated
  using (public.fn_can_access_branch(branch_id));

notify pgrst, 'reload schema';
