-- ════════════════════════════════════════════════════════════════════════
--  0061_receipt_prefixes_settle_and_shifts.sql
--  1) เลขหัวบิล/ใบเสร็จรับเงินแยกตามวิธีชำระเงินแบบ Atomic:
--     - เงินโอน (transfer)   → TR-YYYYMMDD-0001
--     - เงินสด (cash)        → CA-YYYYMMDD-0001
--     - บัตรเครดิต (credit)  → CR-YYYYMMDD-0001
--     - จ่ายตอนรับ (unpaid)  → ใบรับงาน SC-YYYYMMDD-XXXXXX (ยังไม่ออก receipt_no จนกว่ารับเงินจริง)
--  2) เพิ่ม RPC `rrs_settle_service_order` สำหรับรับชำระบิลค้างจ่ายตอนรับของพร้อมออกเลข TR/CA และลง sc_sales ใน transaction เดียว
--  3) เพิ่มตาราง `sc_cash_shifts` สำหรับบันทึกการนับเงินสดปิดกะปลายวัน (ปิด direct client DML)
-- ════════════════════════════════════════════════════════════════════════

grant usage, create on schema public, rrs_private to rrs_command_owner;

alter table public.service_orders
  add column if not exists receipt_no text;

alter table public.service_orders
  add column if not exists paid_at timestamptz;

create unique index if not exists service_orders_tenant_receipt_no_uidx
  on public.service_orders (tenant_id, receipt_no)
  where receipt_no is not null;

create table if not exists rrs_private.receipt_counters (
  tenant_id uuid not null,
  prefix text not null,
  day date not null,
  sequence integer not null,
  primary key (tenant_id, prefix, day)
);
alter table rrs_private.receipt_counters enable row level security;
alter table rrs_private.receipt_counters owner to rrs_command_owner;
revoke all on rrs_private.receipt_counters from public, anon, authenticated;

create or replace function rrs_private.next_receipt_no(
  p_tenant uuid,
  p_payment text,
  p_day date
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_prefix text;
  v_seq integer;
begin
  v_prefix := case p_payment
    when 'transfer' then 'TR'
    when 'cash' then 'CA'
    when 'credit' then 'CR'
    else null
  end;
  if v_prefix is null or p_tenant is null or p_day is null then
    raise exception 'วิธีชำระเงินไม่รองรับการออกเลขใบเสร็จ' using errcode = '22023';
  end if;

  insert into rrs_private.receipt_counters (tenant_id, prefix, day, sequence)
  values (p_tenant, v_prefix, p_day, 1)
  on conflict (tenant_id, prefix, day)
  do update set sequence = rrs_private.receipt_counters.sequence + 1
  returning sequence into v_seq;

  return v_prefix || '-' || to_char(p_day, 'YYYYMMDD') || '-' || lpad(v_seq::text, 4, '0');
end;
$$;

create or replace function public.rrs_create_service_order(
  p_actor uuid,
  p_tenant uuid,
  p_request text,
  p_data jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.profiles%rowtype;
  result jsonb;
  branch uuid;
  customer uuid;
  order_id uuid;
  order_no text;
  receipt_no text := null;
  paid_ts timestamptz := null;
  seq integer;
  gross numeric;
  discount numeric;
  net numeric;
  cash numeric := 0;
  transfer numeric := 0;
  business_date date;
  received_at timestamptz;
  line jsonb;
  selected public.services%rowtype;
  payment text;
begin
  a := rrs_private.service_actor(p_actor, p_tenant, array['admin', 'co_admin', 'staff', 'super_admin']);
  result := rrs_private.replay(p_tenant, p_actor, 'order', p_request, p_data);
  if result is not null then
    return result;
  end if;

  branch := (p_data->>'branch_id')::uuid;
  if not exists (select 1 from public.branches where id = branch and tenant_id = p_tenant and is_active) then
    raise exception 'ไม่มีสิทธิ์สาขาที่รับงาน' using errcode = '42501';
  end if;
  if to_regprocedure('public.fn_user_can_access_branch(uuid,uuid)') is not null then
    if not public.fn_user_can_access_branch(p_actor, branch) then
      raise exception 'ไม่มีสิทธิ์สาขาที่รับงาน' using errcode = '42501';
    end if;
  elsif replace(a.role::text, '-', '_') not in ('admin', 'super_admin') and a.branch_id is distinct from branch then
    raise exception 'ไม่มีสิทธิ์สาขาที่รับงาน' using errcode = '42501';
  end if;

  gross := rrs_private.money((p_data->>'gross')::numeric);
  discount := rrs_private.money((p_data->>'discount')::numeric);
  net := rrs_private.money((p_data->>'net')::numeric);
  business_date := (p_data->>'date')::date;
  payment := p_data->>'payment_method';

  if business_date is null
    or coalesce(payment, '') not in ('cash', 'transfer', 'credit', 'unpaid')
    or discount > gross
    or net <> gross - discount then
    raise exception 'ข้อมูลรับงานหรือยอดเงินไม่ตรงกัน' using errcode = '23514';
  end if;

  if length(btrim(coalesce(p_data->>'customer_name', ''))) not between 1 and 200
    or length(btrim(coalesce(p_data->>'customer_phone', ''))) not between 1 and 40 then
    raise exception 'ชื่อและเบอร์ลูกค้าไม่ถูกต้อง';
  end if;

  if jsonb_typeof(p_data->'services') <> 'array'
    or jsonb_array_length(p_data->'services') not between 1 and 100 then
    raise exception 'รายการบริการไม่ถูกต้อง';
  end if;

  if (select sum(rrs_private.money((value->>'price')::numeric)) from jsonb_array_elements(p_data->'services')) is distinct from gross then
    raise exception 'ยอดรวมบริการไม่ตรงกับยอดรับงาน';
  end if;

  if payment <> 'unpaid' then
    perform rrs_private.assert_open(p_tenant, business_date::text);
  end if;

  if payment = 'cash' then
    cash := net;
  elsif payment in ('transfer', 'credit') then
    transfer := net;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_tenant::text || (p_data->>'customer_phone'), 491));
  select id into customer from public.customers where tenant_id = p_tenant and phone = p_data->>'customer_phone' limit 1;
  if customer is null then
    insert into public.customers (tenant_id, name, phone)
    values (p_tenant, p_data->>'customer_name', p_data->>'customer_phone')
    returning id into customer;
  else
    update public.customers set name = p_data->>'customer_name', updated_at = now()
    where id = customer and tenant_id = p_tenant;
  end if;

  if payment <> 'unpaid' then
    receipt_no := rrs_private.next_receipt_no(p_tenant, payment, business_date);
    order_no := receipt_no;
    paid_ts := now();
  else
    insert into rrs_private.order_counters values (p_tenant, business_date, 1)
    on conflict (tenant_id, day) do update set sequence = rrs_private.order_counters.sequence + 1
    returning sequence into seq;
    order_no := 'SC-' || to_char(business_date, 'YYYYMMDD') || '-' || lpad(seq::text, 6, '0');
  end if;

  received_at := business_date::timestamp at time zone 'Asia/Bangkok';

  insert into public.service_orders (
    tenant_id, branch_id, customer_id, order_no, receipt_no, paid_at,
    customer_name, customer_phone, shoe_brand, shoe_model, shoe_color, shoe_size,
    total_amount, discount_amount, net_amount, payment_method, payment_status, status,
    note, created_by, received_at, cash_amount, transfer_amount
  )
  values (
    p_tenant, branch, customer, order_no, receipt_no, paid_ts,
    p_data->>'customer_name', p_data->>'customer_phone', p_data->>'shoe_brand', p_data->>'shoe_model',
    p_data->>'shoe_color', coalesce(p_data->>'shoe_size', 'M'),
    gross, discount, net, payment,
    case when payment = 'unpaid' then 'unpaid' else 'paid' end,
    'received',
    p_data->>'notes', p_actor, received_at, cash, transfer
  )
  returning id into order_id;

  for line in select value from jsonb_array_elements(p_data->'services') loop
    if nullif(line->>'id', '') is not null then
      select * into selected from public.services where id = (line->>'id')::uuid and tenant_id = p_tenant and is_active;
      if not found then
        raise exception 'ไม่พบบริการที่เลือกในกิจการนี้' using errcode = '42501';
      end if;
    end if;
    if coalesce(line->>'name', '') = '' then
      raise exception 'ชื่อบริการไม่ถูกต้อง';
    end if;
    insert into public.service_order_items (tenant_id, order_id, service_id, service_name, price, quantity)
    values (p_tenant, order_id, nullif(line->>'id', '')::uuid, line->>'name', rrs_private.money((line->>'price')::numeric), 1);
  end loop;

  if payment <> 'unpaid' then
    insert into public.sc_sales (
      tenant_id, date, size_s, size_m, size_l, size_xl,
      grand_total, discount, total_revenue, cash_amount, transfer_amount, amount_paid,
      payment_status, extra_items, recorded_by, last_updated, client_request_id, service_order_id
    )
    values (
      p_tenant, business_date, 0, 0, 0, 0,
      gross, discount, net, cash, transfer, net,
      'ชำระครบ', 'ใบเสร็จ ' || receipt_no, a.display_name, now(), order_id, order_id
    );
  end if;

  result := jsonb_build_object(
    'id', order_id,
    'order_no', order_no,
    'receipt_no', receipt_no,
    'posted_to_books', payment <> 'unpaid',
    'replay', false
  );
  insert into rrs_private.commands values (p_tenant, 'order', p_request, p_actor, p_data, result, now());
  return result;
end;
$$;

-- รับชำระบิล "จ่ายตอนรับ" (unpaid) แบบ Atomic → ออกเลขใบเสร็จ TR/CA/CR + ลง sc_sales ในธุรกรรมเดียว
create or replace function public.rrs_settle_service_order(
  p_actor uuid,
  p_tenant uuid,
  p_request text,
  p_data jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.profiles%rowtype;
  ord public.service_orders%rowtype;
  result jsonb;
  payment text;
  paid_date date;
  v_receipt_no text;
  cash numeric := 0;
  transfer numeric := 0;
begin
  a := rrs_private.service_actor(p_actor, p_tenant, array['admin', 'co_admin', 'staff', 'super_admin']);
  result := rrs_private.replay(p_tenant, p_actor, 'settle_order', p_request, p_data);
  if result is not null then
    return result;
  end if;

  payment := coalesce(p_data->>'payment_method', '');
  paid_date := (p_data->>'paid_date')::date;
  if payment not in ('cash', 'transfer', 'credit') or paid_date is null then
    raise exception 'วิธีรับชำระหรือวันที่ไม่ถูกต้อง' using errcode = '22023';
  end if;

  select * into ord
  from public.service_orders
  where id = (p_data->>'order_id')::uuid and tenant_id = p_tenant
  for update;

  if not found then
    raise exception 'ไม่พบใบรับงานในกิจการนี้' using errcode = '42501';
  end if;

  if ord.branch_id is not null and to_regprocedure('public.fn_user_can_access_branch(uuid,uuid)') is not null then
    if not public.fn_user_can_access_branch(p_actor, ord.branch_id) then
      raise exception 'ไม่มีสิทธิ์ทำรายการของสาขานี้' using errcode = '42501';
    end if;
  end if;

  if ord.status = 'cancelled' then
    raise exception 'ใบงานถูกยกเลิกแล้ว ไม่สามารถรับชำระได้' using errcode = '23514';
  end if;
  if ord.payment_status <> 'unpaid' and ord.payment_method <> 'unpaid' then
    raise exception 'ใบงานนี้รับชำระเงินเรียบร้อยแล้ว' using errcode = '23514';
  end if;

  perform rrs_private.assert_open(p_tenant, paid_date::text);

  v_receipt_no := rrs_private.next_receipt_no(p_tenant, payment, paid_date);
  if payment = 'cash' then
    cash := coalesce(ord.net_amount, 0);
  else
    transfer := coalesce(ord.net_amount, 0);
  end if;

  update public.service_orders
  set
    payment_method = payment,
    payment_status = 'paid',
    receipt_no = v_receipt_no,
    paid_at = now(),
    cash_amount = cash,
    transfer_amount = transfer,
    updated_at = now()
  where id = ord.id and tenant_id = p_tenant;

  if not exists (
    select 1 from public.sc_sales where tenant_id = p_tenant and service_order_id = ord.id
  ) then
    insert into public.sc_sales (
      tenant_id, date, size_s, size_m, size_l, size_xl,
      grand_total, discount, total_revenue, cash_amount, transfer_amount, amount_paid,
      payment_status, extra_items, recorded_by, last_updated, client_request_id, service_order_id
    )
    values (
      p_tenant, paid_date, 0, 0, 0, 0,
      coalesce(ord.total_amount, ord.net_amount, 0),
      coalesce(ord.discount_amount, 0),
      coalesce(ord.net_amount, 0),
      cash, transfer, coalesce(ord.net_amount, 0),
      'ชำระครบ',
      'ใบเสร็จ ' || v_receipt_no || ' (อ้างอิง ' || ord.order_no || ')',
      a.display_name, now(), ord.id, ord.id
    );
  end if;

  result := jsonb_build_object(
    'id', ord.id,
    'order_no', ord.order_no,
    'receipt_no', v_receipt_no,
    'payment_method', payment,
    'posted_to_books', true,
    'replay', false
  );
  insert into rrs_private.commands values (p_tenant, 'settle_order', p_request, p_actor, p_data, result, now());
  return result;
end;
$$;

-- ตารางบันทึกปิดกะ / นับเงินสดในลิ้นชักปลายวัน
create table if not exists public.sc_cash_shifts (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  branch_id uuid not null,
  shift_date date not null,
  opening_float numeric(12,2) not null default 0,
  system_cash_sales numeric(12,2) not null default 0,
  system_transfer_sales numeric(12,2) not null default 0,
  cash_out numeric(12,2) not null default 0,
  expected_cash numeric(12,2) not null default 0,
  actual_cash numeric(12,2) not null default 0,
  variance numeric(12,2) not null default 0,
  note text,
  closed_by uuid references public.profiles(id),
  closed_by_name text,
  created_at timestamptz not null default now()
);

create index if not exists sc_cash_shifts_branch_date_idx
  on public.sc_cash_shifts (tenant_id, branch_id, shift_date desc, created_at desc);

alter table public.sc_cash_shifts enable row level security;
revoke all on public.sc_cash_shifts from public, anon, authenticated;
grant select on public.sc_cash_shifts to authenticated;

drop policy if exists sc_cash_shifts_select on public.sc_cash_shifts;
create policy sc_cash_shifts_select on public.sc_cash_shifts
  for select to authenticated
  using (public.fn_can_access_branch(branch_id));

-- ล็อกเจ้าของฟังก์ชันและสิทธิ์ execute เฉพาะ service_role
do $$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as signature
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where (n.nspname = 'public' and p.proname in ('rrs_create_service_order', 'rrs_settle_service_order'))
       or (n.nspname = 'rrs_private' and p.proname = 'next_receipt_no')
  loop
    execute 'alter function ' || f.signature || ' owner to rrs_command_owner';
    execute 'revoke all on function ' || f.signature || ' from public, anon, authenticated';
    if f.signature::text like 'public.rrs_%' or f.signature::text like 'rrs_%' then
      execute 'grant execute on function ' || f.signature || ' to service_role';
    end if;
  end loop;
  revoke create on schema public, rrs_private from rrs_command_owner;
end $$;

notify pgrst, 'reload schema';
