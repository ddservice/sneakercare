-- ============================================================================
--  DD Care Studio (ehfbmcbeciucftxsscnp) — Clean Production Baseline Schema
--  รวมทุกตาราง sc_* + inv_* + ui_permissions + branding bucket + RLS + Triggers
--  + Views + Audit Logs ครบถึง migration 0037 โดยไม่มีตารางเก่า/data-fix เก่าติดมา
-- ============================================================================

create extension if not exists pgcrypto;

-- ── 1. Core Application Tables (sc_*) ─────────────────────────────────────

create table if not exists sc_users (
  id         bigserial primary key,
  user_id    uuid references auth.users(id) on delete cascade unique,
  username   text not null unique,
  fullname   text default '',
  nickname   text default '',
  role       text not null default 'manager',
  branch_id  uuid,
  created_at timestamptz not null default now()
);

create table if not exists sc_settings (
  key        text primary key,
  value      text not null default '',
  updated_at timestamptz not null default now()
);

create table if not exists sc_sales (
  date            text primary key,
  extra_items     text default '',
  size_s          integer not null default 0,
  size_m          integer not null default 0,
  size_l          integer not null default 0,
  size_xl         integer not null default 0,
  total_revenue   numeric(14,2) not null default 0,
  cash_amount     numeric(14,2) not null default 0,
  transfer_amount numeric(14,2) not null default 0,
  recorded_by     text default '',
  discount        numeric(14,2) not null default 0,
  grand_total     numeric(14,2) not null default 0,
  payment_status  text not null default 'ชำระครบ',
  amount_paid     numeric(14,2) not null default 0,
  last_updated    timestamptz not null default now()
);

create table if not exists sc_payments (
  id            bigserial primary key,
  sale_date     text not null,
  received_date text not null default to_char(current_date, 'YYYY-MM-DD'),
  amount        numeric(14,2) not null default 0,
  pay_method    text not null default 'เงินสด',
  notes         text default '',
  recorded_by   text default '',
  created_at    timestamptz not null default now()
);

create index if not exists sc_idx_payments_sale_date on sc_payments(sale_date);
create index if not exists sc_idx_payments_received_date on sc_payments(received_date);

create table if not exists sc_opex (
  id           bigserial primary key,
  month        text not null,
  category     text not null default '',
  key          text not null,
  name         text not null default '',
  amount       numeric(14,2) not null default 0,
  pay_method   text default '',
  recorded_by  text default '',
  last_updated timestamptz not null default now(),
  unique (month, key)
);

create index if not exists sc_idx_opex_month on sc_opex(month);

create table if not exists sc_opex_history (
  id          bigserial primary key,
  month       text not null,
  version     integer not null default 1,
  saved_by    text not null default '',
  saved_at    timestamptz not null default now(),
  change_note text,
  items       jsonb not null default '[]'::jsonb
);

create index if not exists sc_idx_opex_history_month on sc_opex_history(month, version desc);

create table if not exists sc_employees (
  id           bigserial primary key,
  name         text not null,
  nickname     text default '',
  salary       numeric(14,2) not null default 0,
  position     text default '',
  bank         text default '',
  account      text default '',
  status       text not null default 'Active',
  sso_exempt   boolean not null default false,
  last_updated timestamptz not null default now()
);

-- ── 2. Inventory v2 Enums & Tables (inv_*) ────────────────────────────────

do $$ begin
  create type inv_item_type as enum ('inventory', 'consumable');
exception when duplicate_object then null; end $$;

do $$ begin
  create type inv_txn_type as enum (
    'stock_in', 'stock_out', 'adjustment_increase', 'adjustment_decrease', 'waste'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type inv_txn_status as enum ('approved', 'pending_approval', 'rejected');
exception when duplicate_object then null; end $$;

do $$ begin
  create type inv_audit_action as enum ('INSERT', 'UPDATE', 'DELETE');
exception when duplicate_object then null; end $$;

create table if not exists inv_branches (
  id               uuid primary key default gen_random_uuid(),
  name             text not null,
  address          text,
  phone            text,
  telegram_chat_id text,
  is_active        boolean not null default true,
  created_at       timestamptz not null default now()
);

do $$ begin
  alter table sc_users add constraint sc_users_branch_id_fkey
    foreign key (branch_id) references inv_branches(id);
exception when duplicate_object then null; end $$;

create table if not exists inv_suppliers (
  id         uuid primary key default gen_random_uuid(),
  name       text not null unique,
  phone      text,
  note       text,
  is_active  boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists inv_items (
  id                      uuid primary key default gen_random_uuid(),
  sku                     text unique,
  name                    text not null,
  item_type               inv_item_type not null,
  category                text not null,
  base_unit               text not null,
  purchase_unit           text not null,
  purchase_unit_qty       numeric(12,3) not null default 1,
  default_min_stock_level numeric(14,3) not null default 0,
  is_active               boolean not null default true,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  constraint inv_chk_purchase_unit_qty_positive check (purchase_unit_qty > 0)
);

create index if not exists inv_idx_items_type on inv_items(item_type);
create index if not exists inv_idx_items_active on inv_items(is_active);

create table if not exists inv_item_stock (
  id              uuid primary key default gen_random_uuid(),
  item_id         uuid not null references inv_items(id),
  branch_id       uuid not null references inv_branches(id),
  current_qty     numeric(14,3) not null default 0,
  avg_unit_cost   numeric(14,4) not null default 0,
  min_stock_level numeric(14,3) not null default 0,
  alert_muted     boolean not null default false,
  updated_at      timestamptz not null default now(),
  unique (item_id, branch_id)
);

create index if not exists inv_idx_item_stock_branch on inv_item_stock(branch_id);

create table if not exists inv_stock_transactions (
  id                 uuid primary key default gen_random_uuid(),
  item_id            uuid not null references inv_items(id),
  branch_id          uuid not null references inv_branches(id),
  txn_type           inv_txn_type not null,
  status             inv_txn_status not null default 'approved',
  quantity_delta     numeric(14,3) not null,
  unit_cost_snapshot numeric(14,4) not null default 0,
  total_cost         numeric(14,2) generated always as (abs(quantity_delta) * unit_cost_snapshot) stored,
  supplier_id        uuid references inv_suppliers(id),
  transaction_date   date not null default current_date,
  reference_type     text,
  reference_note     text,
  corrects_txn_id    uuid references inv_stock_transactions(id),
  reason             text,
  performed_by       uuid not null references sc_users(user_id),
  approved_by        uuid references sc_users(user_id),
  created_at         timestamptz not null default now(),
  constraint inv_chk_reason_required check (
    txn_type not in ('adjustment_increase','adjustment_decrease','waste') or (reason is not null and length(trim(reason)) > 0)
  ),
  constraint inv_chk_delta_sign check (
    (txn_type in ('stock_in','adjustment_increase') and quantity_delta > 0) or
    (txn_type in ('stock_out','adjustment_decrease','waste') and quantity_delta < 0)
  )
);

create index if not exists inv_idx_stock_txn_item_branch on inv_stock_transactions(item_id, branch_id, created_at desc);
create index if not exists inv_idx_stock_txn_status on inv_stock_transactions(status);
create index if not exists inv_idx_stock_txn_date on inv_stock_transactions(transaction_date);

revoke update, delete on inv_stock_transactions from authenticated, anon;

create table if not exists inv_audit_logs (
  id           bigint generated always as identity primary key,
  table_name   text not null,
  record_id    text not null,
  action       inv_audit_action not null,
  performed_by uuid references sc_users(user_id),
  performed_at timestamptz not null default now(),
  before_data  jsonb,
  after_data   jsonb,
  reason       text
);

create index if not exists inv_idx_audit_logs_table_record on inv_audit_logs(table_name, record_id);
revoke update, delete, insert on inv_audit_logs from authenticated, anon;

create table if not exists inv_notification_log (
  id        uuid primary key default gen_random_uuid(),
  item_id   uuid not null references inv_items(id),
  branch_id uuid not null references inv_branches(id),
  channel   text not null,
  message   text not null,
  sent_at   timestamptz not null default now()
);

create table if not exists inv_integration_secrets (
  key        text primary key,
  value      text not null,
  updated_by uuid references sc_users(user_id),
  updated_at timestamptz not null default now()
);

create table if not exists ui_permissions (
  role        text not null,
  feature_key text not null,
  visible     boolean not null default true,
  updated_by  uuid references sc_users(user_id),
  updated_at  timestamptz not null default now(),
  primary key (role, feature_key),
  constraint chk_ui_permissions_role check (role in ('co-admin', 'manager'))
);

-- ── 3. Helper & Business Logic Functions (SECURITY DEFINER + pinned search_path) ──

create or replace function sc_get_my_role() returns text as $$
  select role from sc_users where user_id = auth.uid();
$$ language sql stable security definer set search_path = public, pg_temp;

create or replace function inv_fn_current_role() returns text as $$
  select role from sc_users where user_id = auth.uid();
$$ language sql stable security definer set search_path = public, pg_temp;

create or replace function inv_fn_current_branch() returns uuid as $$
  select branch_id from sc_users where user_id = auth.uid();
$$ language sql stable security definer set search_path = public, pg_temp;

create or replace function inv_fn_apply_stock_transaction()
returns trigger as $$
declare
  v_old_qty     numeric(14,3);
  v_old_cost    numeric(14,4);
  v_new_qty     numeric(14,3);
  v_new_cost    numeric(14,4);
  v_default_min numeric(14,3);
begin
  if new.status <> 'approved' then
    return new;
  end if;

  select current_qty, avg_unit_cost into v_old_qty, v_old_cost
  from inv_item_stock where item_id = new.item_id and branch_id = new.branch_id for update;

  if not found then
    v_old_qty := 0;
    v_old_cost := 0;
    if new.txn_type != 'stock_in' then
      raise exception 'ไม่มีสต๊อกของสินค้านี้ในสาขานี้ ไม่สามารถเบิก/ปรับลด/ตัดของเสียได้';
    end if;
    select default_min_stock_level into v_default_min from inv_items where id = new.item_id;
  end if;

  if new.txn_type = 'stock_in' then
    v_new_qty := v_old_qty + new.quantity_delta;
    if v_new_qty > 0 then
      v_new_cost := ((v_old_qty * v_old_cost) + (new.quantity_delta * new.unit_cost_snapshot)) / v_new_qty;
    else
      v_new_cost := new.unit_cost_snapshot;
    end if;

    insert into inv_item_stock (item_id, branch_id, current_qty, avg_unit_cost, min_stock_level, updated_at)
    values (new.item_id, new.branch_id, v_new_qty, v_new_cost, coalesce(v_default_min, 0), now())
    on conflict (item_id, branch_id) do update
      set current_qty = v_new_qty, avg_unit_cost = v_new_cost, updated_at = now();
  else
    new.unit_cost_snapshot := v_old_cost;
    update inv_item_stock
      set current_qty = greatest(0, v_old_qty + new.quantity_delta), updated_at = now()
      where item_id = new.item_id and branch_id = new.branch_id;
  end if;

  return new;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;

create or replace function inv_fn_write_audit_log()
returns trigger as $$
declare
  v_actor     uuid;
  v_before    jsonb;
  v_after     jsonb;
  v_record_id text;
  v_reason    text;
begin
  begin
    v_actor := auth.uid();
  exception when others then
    v_actor := null;
  end;

  v_before := case when TG_OP in ('UPDATE','DELETE') then to_jsonb(old) else null end;
  v_after  := case when TG_OP in ('UPDATE','INSERT') then to_jsonb(new) else null end;

  v_record_id := coalesce(
    (case when TG_OP = 'DELETE' then v_before else v_after end) ->> 'id',
    (case when TG_OP = 'DELETE' then v_before else v_after end) ->> 'key',
    (case when TG_OP = 'DELETE' then v_before else v_after end) ->> 'date',
    ''
  );

  v_reason := case when TG_TABLE_NAME = 'inv_stock_transactions' then v_after ->> 'reason' else null end;

  if TG_TABLE_NAME = 'inv_integration_secrets' then
    if v_before is not null then v_before := jsonb_set(v_before, '{value}', '"***masked***"'); end if;
    if v_after  is not null then v_after  := jsonb_set(v_after,  '{value}', '"***masked***"'); end if;
  end if;

  insert into inv_audit_logs(table_name, record_id, action, performed_by, before_data, after_data, reason)
  values (
    TG_TABLE_NAME,
    v_record_id,
    TG_OP::inv_audit_action,
    coalesce(v_actor, ((case when TG_OP = 'DELETE' then v_before else v_after end) ->> 'performed_by')::uuid),
    v_before,
    v_after,
    v_reason
  );

  return coalesce(new, old);
end;
$$ language plpgsql security definer set search_path = public, pg_temp;

create or replace function inv_fn_approve_adjustment(p_txn_id uuid, p_approve boolean)
returns void as $$
declare
  v_txn inv_stock_transactions%rowtype;
begin
  if inv_fn_current_role() not in ('admin', 'co-admin') then
    raise exception 'เฉพาะ Admin และ Co-Admin เท่านั้นที่อนุมัติการปรับปรุงสต๊อกได้';
  end if;

  select * into v_txn from inv_stock_transactions
    where id = p_txn_id and status = 'pending_approval'
    for update;
  if not found then
    raise exception 'ไม่พบรายการที่รออนุมัติ';
  end if;

  if inv_fn_current_role() = 'co-admin' and v_txn.branch_id != inv_fn_current_branch() then
    raise exception 'ไม่มีสิทธิ์อนุมัติรายการของสาขาอื่น';
  end if;

  if p_approve then
    update inv_stock_transactions set status = 'approved', approved_by = auth.uid() where id = p_txn_id;

    if v_txn.txn_type = 'adjustment_increase' then
      insert into inv_item_stock (item_id, branch_id, current_qty, updated_at)
      values (v_txn.item_id, v_txn.branch_id, v_txn.quantity_delta, now())
      on conflict (item_id, branch_id) do update
        set current_qty = inv_item_stock.current_qty + v_txn.quantity_delta, updated_at = now();
    else
      update inv_item_stock set current_qty = greatest(0, current_qty + v_txn.quantity_delta), updated_at = now()
        where item_id = v_txn.item_id and branch_id = v_txn.branch_id;
      if not found then
        raise exception 'ไม่มีสต๊อกของสินค้านี้ในสาขานี้ ไม่สามารถอนุมัติปรับลดได้';
      end if;
    end if;
  else
    update inv_stock_transactions set status = 'rejected', approved_by = auth.uid() where id = p_txn_id;
  end if;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;

create or replace function inv_fn_set_min_stock_level(p_item_id uuid, p_branch_id uuid, p_new_min numeric)
returns void as $$
begin
  if not (inv_fn_current_role() = 'admin' or (inv_fn_current_role() = 'co-admin' and p_branch_id = inv_fn_current_branch())) then
    raise exception 'ไม่มีสิทธิ์แก้ไขจุดสั่งซื้อขั้นต่ำของสาขานี้';
  end if;
  if p_new_min < 0 then
    raise exception 'จุดสั่งซื้อขั้นต่ำต้องไม่ติดลบ';
  end if;

  update inv_item_stock set min_stock_level = p_new_min, updated_at = now()
    where item_id = p_item_id and branch_id = p_branch_id;

  if not found then
    insert into inv_item_stock (item_id, branch_id, min_stock_level)
    values (p_item_id, p_branch_id, p_new_min);
  end if;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;

create or replace function inv_fn_set_alert_muted(p_item_id uuid, p_branch_id uuid, p_muted boolean)
returns void as $$
begin
  if not (inv_fn_current_role() = 'admin' or (inv_fn_current_role() = 'co-admin' and p_branch_id = inv_fn_current_branch())) then
    raise exception 'ไม่มีสิทธิ์แก้ไขการแจ้งเตือนของสาขานี้';
  end if;

  update inv_item_stock set alert_muted = p_muted, updated_at = now()
    where item_id = p_item_id and branch_id = p_branch_id;

  if not found then
    insert into inv_item_stock (item_id, branch_id, alert_muted)
    values (p_item_id, p_branch_id, p_muted);
  end if;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;

create or replace function inv_fn_set_integration_secret(p_key text, p_value text)
returns void as $$
begin
  if inv_fn_current_role() not in ('admin', 'co-admin') then
    raise exception 'เฉพาะ Admin และ Co-Admin เท่านั้นที่ตั้งค่า integration secret ได้';
  end if;
  if p_value is null or length(trim(p_value)) = 0 then
    raise exception 'ค่า secret ห้ามว่าง';
  end if;

  insert into inv_integration_secrets(key, value, updated_by, updated_at)
  values (p_key, p_value, auth.uid(), now())
  on conflict (key) do update set value = p_value, updated_by = auth.uid(), updated_at = now();
end;
$$ language plpgsql security definer set search_path = public, pg_temp;

create or replace function inv_fn_integration_secret_status(p_key text)
returns table (is_set boolean, value_suffix text, updated_at timestamptz) as $$
begin
  if inv_fn_current_role() not in ('admin', 'co-admin') then
    raise exception 'เฉพาะ Admin และ Co-Admin เท่านั้นที่ดูสถานะ integration secret ได้';
  end if;

  return query
  select true, right(s.value, 4), s.updated_at
  from inv_integration_secrets s where s.key = p_key
  union all
  select false, null::text, null::timestamptz
  where not exists (select 1 from inv_integration_secrets where key = p_key)
  limit 1;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;

-- ── 4. Triggers (Stock Moving Average + Full Audit Trail) ─────────────────

drop trigger if exists inv_trg_apply_stock_transaction on inv_stock_transactions;
create trigger inv_trg_apply_stock_transaction
before insert on inv_stock_transactions
for each row execute function inv_fn_apply_stock_transaction();

drop trigger if exists inv_trg_audit_items on inv_items;
create trigger inv_trg_audit_items
after insert or update or delete on inv_items
for each row execute function inv_fn_write_audit_log();

drop trigger if exists inv_trg_audit_item_stock on inv_item_stock;
create trigger inv_trg_audit_item_stock
after insert or update or delete on inv_item_stock
for each row execute function inv_fn_write_audit_log();

drop trigger if exists inv_trg_audit_stock_transactions on inv_stock_transactions;
create trigger inv_trg_audit_stock_transactions
after insert on inv_stock_transactions
for each row execute function inv_fn_write_audit_log();

drop trigger if exists inv_trg_audit_branches on inv_branches;
create trigger inv_trg_audit_branches
after insert or update on inv_branches
for each row execute function inv_fn_write_audit_log();

drop trigger if exists inv_trg_audit_suppliers on inv_suppliers;
create trigger inv_trg_audit_suppliers
after insert or update or delete on inv_suppliers
for each row execute function inv_fn_write_audit_log();

drop trigger if exists inv_trg_audit_integration_secrets on inv_integration_secrets;
create trigger inv_trg_audit_integration_secrets
after insert or update on inv_integration_secrets
for each row execute function inv_fn_write_audit_log();

drop trigger if exists sc_trg_audit_opex on sc_opex;
create trigger sc_trg_audit_opex
after insert or update or delete on sc_opex
for each row execute function inv_fn_write_audit_log();

drop trigger if exists sc_trg_audit_payments on sc_payments;
create trigger sc_trg_audit_payments
after insert or update or delete on sc_payments
for each row execute function inv_fn_write_audit_log();

drop trigger if exists sc_trg_audit_sales on sc_sales;
create trigger sc_trg_audit_sales
after insert or update or delete on sc_sales
for each row execute function inv_fn_write_audit_log();

drop trigger if exists sc_trg_audit_users on sc_users;
create trigger sc_trg_audit_users
after insert or update or delete on sc_users
for each row execute function inv_fn_write_audit_log();

drop trigger if exists sc_trg_audit_employees on sc_employees;
create trigger sc_trg_audit_employees
after insert or update or delete on sc_employees
for each row execute function inv_fn_write_audit_log();

-- ── 5. Views ──────────────────────────────────────────────────────────────

create or replace view inv_v_low_stock
with (security_invoker = true) as
select
  s.branch_id, b.name as branch_name,
  i.id as item_id, i.name, i.item_type, i.category,
  s.current_qty, s.min_stock_level, i.base_unit
from inv_item_stock s
join inv_items i on i.id = s.item_id
join inv_branches b on b.id = s.branch_id
where i.is_active = true and s.current_qty <= s.min_stock_level and s.alert_muted = false;

create or replace view inv_v_inventory_value
with (security_invoker = true) as
select
  s.branch_id, b.name as branch_name,
  i.item_type,
  sum(s.current_qty * s.avg_unit_cost) as total_value
from inv_item_stock s
join inv_items i on i.id = s.item_id
join inv_branches b on b.id = s.branch_id
where i.is_active = true
group by s.branch_id, b.name, i.item_type;

create or replace view inv_v_top_consumed_items_30d
with (security_invoker = true) as
select branch_id, item_id, name, base_unit, total_qty_used, total_cost_used from (
  select
    st.branch_id, i.id as item_id, i.name, i.base_unit,
    sum(abs(st.quantity_delta)) as total_qty_used,
    sum(st.total_cost) as total_cost_used,
    row_number() over (partition by st.branch_id order by sum(abs(st.quantity_delta)) desc) as rn
  from inv_stock_transactions st
  join inv_items i on i.id = st.item_id
  where st.txn_type = 'stock_out'
    and st.status = 'approved'
    and st.created_at >= now() - interval '30 days'
  group by st.branch_id, i.id, i.name, i.base_unit
) ranked
where rn <= 3;

create or replace view inv_v_monthly_cogs
with (security_invoker = true) as
select
  branch_id,
  date_trunc('month', created_at) as month,
  sum(total_cost) as cogs
from inv_stock_transactions
where txn_type in ('stock_out','waste') and status = 'approved'
group by 1, 2
order by 2 desc;

-- ตั้งใจให้ security_invoker = false เพื่อให้ manager/staff เห็น current_qty โดยไม่เห็น avg_unit_cost
create or replace view inv_v_item_stock
with (security_invoker = false) as
select id, item_id, branch_id, current_qty, min_stock_level, alert_muted, updated_at
from inv_item_stock
where inv_fn_current_role() = 'admin' or branch_id = inv_fn_current_branch();

grant select on inv_v_item_stock to authenticated;

-- ── 6. Row Level Security (Hardened to 0035) ──────────────────────────────

alter table sc_users enable row level security;
alter table sc_settings enable row level security;
alter table sc_sales enable row level security;
alter table sc_payments enable row level security;
alter table sc_opex enable row level security;
alter table sc_opex_history enable row level security;
alter table sc_employees enable row level security;
alter table ui_permissions enable row level security;
alter table inv_branches enable row level security;
alter table inv_suppliers enable row level security;
alter table inv_items enable row level security;
alter table inv_item_stock enable row level security;
alter table inv_stock_transactions enable row level security;
alter table inv_audit_logs enable row level security;
alter table inv_notification_log enable row level security;
alter table inv_integration_secrets enable row level security;

revoke select, insert, update, delete on inv_integration_secrets from authenticated, anon;
revoke select, insert, update, delete on inv_notification_log from authenticated, anon;
revoke insert, update, delete on inv_item_stock from authenticated, anon;

-- sc_users
drop policy if exists sc_users_select_own_or_admin on sc_users;
create policy sc_users_select_own_or_admin on sc_users for select to authenticated using (
  user_id = auth.uid() or sc_get_my_role() = 'admin'
);
drop policy if exists sc_users_admin_all on sc_users;
create policy sc_users_admin_all on sc_users for all to authenticated using (
  sc_get_my_role() = 'admin'
) with check (
  sc_get_my_role() = 'admin'
);

-- sc_settings
drop policy if exists sc_settings_select on sc_settings;
create policy sc_settings_select on sc_settings for select to authenticated using (true);
drop policy if exists sc_settings_write on sc_settings;
create policy sc_settings_write on sc_settings for all to authenticated using (
  sc_get_my_role() in ('admin', 'co-admin')
) with check (
  sc_get_my_role() in ('admin', 'co-admin')
);

-- sc_sales
drop policy if exists sc_sales_select on sc_sales;
create policy sc_sales_select on sc_sales for select to authenticated using (true);
drop policy if exists sc_sales_insert on sc_sales;
create policy sc_sales_insert on sc_sales for insert to authenticated with check (true);
drop policy if exists sc_sales_update on sc_sales;
create policy sc_sales_update on sc_sales for update to authenticated using (true) with check (true);
drop policy if exists sc_sales_delete_admin on sc_sales;
create policy sc_sales_delete_admin on sc_sales for delete to authenticated using (
  sc_get_my_role() in ('admin', 'co-admin')
);

-- sc_payments
drop policy if exists sc_payments_select on sc_payments;
create policy sc_payments_select on sc_payments for select to authenticated using (true);
drop policy if exists sc_payments_insert on sc_payments;
create policy sc_payments_insert on sc_payments for insert to authenticated with check (true);
drop policy if exists sc_payments_update on sc_payments;
create policy sc_payments_update on sc_payments for update to authenticated using (true) with check (true);
drop policy if exists sc_payments_delete_admin_co_admin on sc_payments;
create policy sc_payments_delete_admin_co_admin on sc_payments for delete to authenticated using (
  sc_get_my_role() in ('admin', 'co-admin')
);

-- sc_opex
drop policy if exists sc_opex_select on sc_opex;
create policy sc_opex_select on sc_opex for select to authenticated using (true);
drop policy if exists sc_opex_insert on sc_opex;
create policy sc_opex_insert on sc_opex for insert to authenticated with check (true);
drop policy if exists sc_opex_update on sc_opex;
create policy sc_opex_update on sc_opex for update to authenticated using (true) with check (true);
drop policy if exists sc_opex_delete_admin on sc_opex;
create policy sc_opex_delete_admin on sc_opex for delete to authenticated using (
  sc_get_my_role() in ('admin', 'co-admin')
);

-- sc_opex_history
drop policy if exists sc_opex_history_admin_co_admin on sc_opex_history;
create policy sc_opex_history_admin_co_admin on sc_opex_history for all to authenticated using (
  sc_get_my_role() in ('admin', 'co-admin')
) with check (
  sc_get_my_role() in ('admin', 'co-admin')
);

-- sc_employees
drop policy if exists sc_employees_admin_co_admin on sc_employees;
create policy sc_employees_admin_co_admin on sc_employees for all to authenticated using (
  sc_get_my_role() in ('admin', 'co-admin')
) with check (
  sc_get_my_role() in ('admin', 'co-admin')
);

-- ui_permissions
drop policy if exists ui_permissions_select on ui_permissions;
create policy ui_permissions_select on ui_permissions for select to authenticated using (true);
drop policy if exists ui_permissions_write on ui_permissions;
create policy ui_permissions_write on ui_permissions for all to authenticated using (
  sc_get_my_role() = 'admin'
) with check (
  sc_get_my_role() = 'admin'
);

-- inv_branches
drop policy if exists inv_p_branches_select on inv_branches;
create policy inv_p_branches_select on inv_branches for select to authenticated using (true);
drop policy if exists inv_p_branches_write on inv_branches;
create policy inv_p_branches_write on inv_branches for all to authenticated using (
  inv_fn_current_role() in ('admin', 'co-admin')
) with check (
  inv_fn_current_role() in ('admin', 'co-admin')
);

-- inv_suppliers
drop policy if exists inv_p_suppliers_select on inv_suppliers;
create policy inv_p_suppliers_select on inv_suppliers for select to authenticated using (
  inv_fn_current_role() in ('admin', 'co-admin')
);
drop policy if exists inv_p_suppliers_write on inv_suppliers;
create policy inv_p_suppliers_write on inv_suppliers for all to authenticated using (
  inv_fn_current_role() in ('admin', 'co-admin')
) with check (
  inv_fn_current_role() in ('admin', 'co-admin')
);

-- inv_items
drop policy if exists inv_p_items_select on inv_items;
create policy inv_p_items_select on inv_items for select to authenticated using (true);
drop policy if exists inv_p_items_write_admin_co_admin on inv_items;
create policy inv_p_items_write_admin_co_admin on inv_items for all to authenticated using (
  inv_fn_current_role() in ('admin', 'co-admin')
) with check (
  inv_fn_current_role() in ('admin', 'co-admin')
);

-- inv_item_stock
drop policy if exists inv_p_item_stock_select on inv_item_stock;
create policy inv_p_item_stock_select on inv_item_stock for select to authenticated using (
  inv_fn_current_role() = 'admin'
  or (inv_fn_current_role() = 'co-admin' and branch_id = inv_fn_current_branch())
);

-- inv_stock_transactions
drop policy if exists inv_p_stock_txn_select on inv_stock_transactions;
create policy inv_p_stock_txn_select on inv_stock_transactions for select to authenticated using (
  inv_fn_current_role() = 'admin'
  or (inv_fn_current_role() = 'co-admin' and branch_id = inv_fn_current_branch())
);
drop policy if exists inv_p_stock_txn_insert_staff on inv_stock_transactions;
create policy inv_p_stock_txn_insert_staff on inv_stock_transactions for insert to authenticated with check (
  inv_fn_current_role() in ('staff', 'manager')
  and txn_type = 'stock_out'
  and performed_by = auth.uid()
  and branch_id = inv_fn_current_branch()
);
drop policy if exists inv_p_stock_txn_insert_co_admin on inv_stock_transactions;
create policy inv_p_stock_txn_insert_co_admin on inv_stock_transactions for insert to authenticated with check (
  inv_fn_current_role() = 'co-admin'
  and txn_type in ('stock_in','stock_out','adjustment_increase','adjustment_decrease','waste')
  and performed_by = auth.uid()
  and branch_id = inv_fn_current_branch()
);
drop policy if exists inv_p_stock_txn_insert_admin on inv_stock_transactions;
create policy inv_p_stock_txn_insert_admin on inv_stock_transactions for insert to authenticated with check (
  inv_fn_current_role() = 'admin' and performed_by = auth.uid()
);

-- inv_audit_logs
drop policy if exists inv_p_audit_logs_select on inv_audit_logs;
create policy inv_p_audit_logs_select on inv_audit_logs for select to authenticated using (
  inv_fn_current_role() in ('admin', 'co-admin')
);

-- ── 7. Function Execute Grants (Hardened per 0035) ────────────────────────

revoke execute on function inv_fn_apply_stock_transaction() from public, anon, authenticated;
revoke execute on function inv_fn_write_audit_log() from public, anon, authenticated;

revoke execute on function inv_fn_approve_adjustment(uuid, boolean) from public, anon;
revoke execute on function inv_fn_current_branch() from public, anon;
revoke execute on function inv_fn_current_role() from public, anon;
revoke execute on function inv_fn_integration_secret_status(text) from public, anon;
revoke execute on function inv_fn_set_alert_muted(uuid, uuid, boolean) from public, anon;
revoke execute on function inv_fn_set_integration_secret(text, text) from public, anon;
revoke execute on function inv_fn_set_min_stock_level(uuid, uuid, numeric) from public, anon;
revoke execute on function sc_get_my_role() from public, anon;

grant execute on function inv_fn_approve_adjustment(uuid, boolean) to authenticated;
grant execute on function inv_fn_current_branch() to authenticated;
grant execute on function inv_fn_current_role() to authenticated;
grant execute on function inv_fn_integration_secret_status(text) to authenticated;
grant execute on function inv_fn_set_alert_muted(uuid, uuid, boolean) to authenticated;
grant execute on function inv_fn_set_integration_secret(text, text) to authenticated;
grant execute on function inv_fn_set_min_stock_level(uuid, uuid, numeric) to authenticated;
grant execute on function sc_get_my_role() to authenticated;

-- ── 8. Storage Bucket: branding ───────────────────────────────────────────

insert into storage.buckets (id, name, public)
values ('branding', 'branding', true)
on conflict (id) do nothing;

drop policy if exists branding_public_read on storage.objects;
create policy branding_public_read on storage.objects for select using (
  bucket_id = 'branding'
);
drop policy if exists branding_admin_write on storage.objects;
create policy branding_admin_write on storage.objects for insert with check (
  bucket_id = 'branding' and sc_get_my_role() in ('admin', 'co-admin')
);
drop policy if exists branding_admin_update on storage.objects;
create policy branding_admin_update on storage.objects for update using (
  bucket_id = 'branding' and sc_get_my_role() in ('admin', 'co-admin')
);
drop policy if exists branding_admin_delete on storage.objects;
create policy branding_admin_delete on storage.objects for delete using (
  bucket_id = 'branding' and sc_get_my_role() in ('admin', 'co-admin')
);

-- ── 9. Initial Seed Data ──────────────────────────────────────────────────

insert into inv_branches (name)
select 'DD Care Studio'
where not exists (select 1 from inv_branches);

insert into sc_settings (key, value) values
  ('name', 'DD Care Studio'),
  ('price_s', '200'),
  ('price_m', '400'),
  ('price_l', '600'),
  ('price_xl', '800')
on conflict (key) do nothing;

insert into ui_permissions (role, feature_key, visible) values
  ('co-admin', 'card_user_mgmt',            false),
  ('co-admin', 'card_data_purge',           true),
  ('co-admin', 'card_data_import',          true),
  ('co-admin', 'tab_settings',              true),
  ('co-admin', 'inv_card_items',            true),
  ('co-admin', 'inv_card_suppliers',        true),
  ('co-admin', 'inv_card_stock_in',         true),
  ('co-admin', 'inv_card_adjustment',       true),
  ('co-admin', 'inv_card_pending',          true),
  ('co-admin', 'inv_card_audit',            true),
  ('co-admin', 'inv_card_purchase_history', true),
  ('co-admin', 'inv_card_settings',         true),
  ('co-admin', 'inv_cost_col_head',         true),
  ('manager',  'card_user_mgmt',            false),
  ('manager',  'card_data_purge',           false),
  ('manager',  'card_data_import',          false),
  ('manager',  'tab_settings',              false),
  ('manager',  'inv_card_items',            false),
  ('manager',  'inv_card_suppliers',        false),
  ('manager',  'inv_card_stock_in',         false),
  ('manager',  'inv_card_adjustment',       false),
  ('manager',  'inv_card_pending',          false),
  ('manager',  'inv_card_audit',            false),
  ('manager',  'inv_card_purchase_history', false),
  ('manager',  'inv_card_settings',         false),
  ('manager',  'inv_cost_col_head',         false)
on conflict (role, feature_key) do nothing;
