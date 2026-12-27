-- ════════════════════════════════════════════════════════════════════════
--  0068_dropoff_partners_and_express_commission.sql
--  1) ทะเบียนจุดฝากรับ Drop-off Partner (เช่น Lion Fitness 5%, Wash Happens เหมาจ่าย)
--  2) ประวัติการจ่ายค่าคอมมิชชัน Drop-off รายเดือน พร้อมสลิปและเชื่อมหน้ารายจ่าย
--  3) ผูก Drop-off Partner ใน service_orders และตั้งค่าค่าคอมซักด่วนใน services
-- ════════════════════════════════════════════════════════════════════════

create table if not exists public.sc_dropoff_partners (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  branch_id uuid null references public.inv_branches(id) on delete set null,
  name text not null check (length(btrim(name)) between 1 and 120),
  commission_type text not null default 'percent' check (
    commission_type in ('percent', 'fixed_monthly', 'fixed_per_order')
  ),
  commission_rate numeric(10, 2) not null default 5 check (
    commission_rate >= 0 and commission_rate <= 1000000
  ),
  contact_name text not null default '' check (length(contact_name) <= 120),
  phone text not null default '' check (length(phone) <= 40),
  note text not null default '' check (length(note) <= 500),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists sc_dropoff_partners_tenant_idx
  on public.sc_dropoff_partners (tenant_id, is_active, name);

alter table public.sc_dropoff_partners enable row level security;

revoke all on public.sc_dropoff_partners from public, anon, authenticated;
grant select on public.sc_dropoff_partners to authenticated;
grant all on public.sc_dropoff_partners to service_role;

drop policy if exists sc_dropoff_partners_select on public.sc_dropoff_partners;
create policy sc_dropoff_partners_select
  on public.sc_dropoff_partners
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
          or p.tenant_id = sc_dropoff_partners.tenant_id
        )
    )
  );

create table if not exists public.sc_dropoff_payouts (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  branch_id uuid null references public.inv_branches(id) on delete set null,
  partner_id uuid not null references public.sc_dropoff_partners(id) on delete cascade,
  period_ym text not null check (period_ym ~ '^\d{4}-\d{2}$'),
  gross_sales numeric(14, 2) not null default 0 check (gross_sales >= 0),
  order_count integer not null default 0 check (order_count >= 0),
  commission_amount numeric(14, 2) not null check (commission_amount >= 0 and commission_amount < 100000000),
  paid_date date not null,
  pay_method text not null default 'เงินสด' check (length(btrim(pay_method)) between 1 and 40),
  slip_url text null check (
    slip_url is null or (length(slip_url) <= 500 and slip_url ~ '^https://')
  ),
  note text not null default '' check (length(note) <= 500),
  opex_id bigint null,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  unique (tenant_id, partner_id, period_ym)
);

create index if not exists sc_dropoff_payouts_tenant_period_idx
  on public.sc_dropoff_payouts (tenant_id, period_ym desc);

alter table public.sc_dropoff_payouts enable row level security;

revoke all on public.sc_dropoff_payouts from public, anon, authenticated;
grant select on public.sc_dropoff_payouts to authenticated;
grant all on public.sc_dropoff_payouts to service_role;

drop policy if exists sc_dropoff_payouts_select on public.sc_dropoff_payouts;
create policy sc_dropoff_payouts_select
  on public.sc_dropoff_payouts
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
            p.role in ('admin', 'co_admin')
            and p.tenant_id = sc_dropoff_payouts.tenant_id
          )
        )
    )
  );

alter table public.service_orders
  add column if not exists dropoff_partner_id uuid null references public.sc_dropoff_partners(id) on delete set null,
  add column if not exists dropoff_partner_name text null,
  add column if not exists dropoff_commission_rate numeric(10, 2) null,
  add column if not exists dropoff_commission_amount numeric(12, 2) not null default 0;

create index if not exists service_orders_dropoff_partner_idx
  on public.service_orders (tenant_id, dropoff_partner_id, received_at desc)
  where dropoff_partner_id is not null;

alter table public.services
  add column if not exists is_express boolean not null default false,
  add column if not exists staff_commission_amount numeric(10, 2) not null default 0;

notify pgrst, 'reload schema';
