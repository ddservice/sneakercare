-- ════════════════════════════════════════════════════════════════════════
--  0069_operational_upgrades_r1_to_r3.sql
--  Round 1:
--    1) POS สลับวิธีชำระเงินแบบ Atomic (Void เลขเก่า + ออกเลขใหม่ TR/CA/CR/MX)
--       และรองรับจ่ายผสม สด+โอน (mixed) + รับมัดจำบางส่วน (partial)
--    2) เงินสดจ่ายออกย่อยหน้าร้าน (sc_cash_shift_outs) เชื่อมปิดกะกับ /expenses
--    3) หมวดเงินยืม/คืนกรรมการ (director_loan_out / director_loan_repay) + via_account
--  Round 2:
--    4) คอลัมน์ประวัติลูกค้าเดิม + แท็ก VIP/B2B + ภาษาที่ต้องการ (TH/EN) บน customers
--  Round 3:
--    5) ตาราง PIN พนักงานหน้าเคาน์เตอร์ (sc_cashier_pins) ปิดการอ่าน pin_hash จาก client
-- ════════════════════════════════════════════════════════════════════════

grant usage, create on schema public, rrs_private to rrs_command_owner;

-- ── 1) service_orders: amount_paid, receipt_history, cashier_name ────────
alter table public.service_orders
  add column if not exists amount_paid numeric(12,2) not null default 0;

alter table public.service_orders
  add column if not exists receipt_history jsonb not null default '[]'::jsonb;

alter table public.service_orders
  add column if not exists cashier_name text;

update public.service_orders
set amount_paid = coalesce(net_amount, 0)
where payment_status = 'paid' and amount_paid = 0 and coalesce(net_amount, 0) > 0;

-- รองรับ prefix MX สำหรับบิลจ่ายผสม สด+โอน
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
    when 'mixed' then 'MX'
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

-- อัปเกรด rrs_create_service_order: รองรับ mixed, partial deposit และ cashier_name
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
  paid_now numeric := 0;
  v_pay_status text := 'unpaid';
  business_date date;
  received_at timestamptz;
  line jsonb;
  selected public.services%rowtype;
  payment text;
  v_cashier text;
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
  v_cashier := coalesce(nullif(btrim(p_data->>'cashier_name'), ''), a.display_name);

  if business_date is null
    or coalesce(payment, '') not in ('cash', 'transfer', 'credit', 'mixed', 'unpaid')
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

  if payment = 'mixed' then
    cash := rrs_private.money(coalesce((p_data->>'cash_amount')::numeric, 0));
    transfer := rrs_private.money(coalesce((p_data->>'transfer_amount')::numeric, 0));
    paid_now := cash + transfer;
    if cash <= 0 or transfer <= 0 or paid_now > net then
      raise exception 'ยอดจ่ายผสม (เงินสด + โอน) ต้องมากกว่า 0 ทั้งคู่และไม่เกินยอดสุทธิ' using errcode = '23514';
    end if;
  elsif payment = 'cash' then
    paid_now := case when p_data ? 'paid_amount' and nullif(p_data->>'paid_amount', '') is not null
      then rrs_private.money((p_data->>'paid_amount')::numeric)
      else net end;
    if paid_now <= 0 or paid_now > net then
      raise exception 'ยอดรับชำระไม่ถูกต้อง' using errcode = '23514';
    end if;
    cash := paid_now;
  elsif payment in ('transfer', 'credit') then
    paid_now := case when p_data ? 'paid_amount' and nullif(p_data->>'paid_amount', '') is not null
      then rrs_private.money((p_data->>'paid_amount')::numeric)
      else net end;
    if paid_now <= 0 or paid_now > net then
      raise exception 'ยอดรับชำระไม่ถูกต้อง' using errcode = '23514';
    end if;
    transfer := paid_now;
  end if;

  if payment = 'unpaid' then
    v_pay_status := 'unpaid';
  elsif paid_now < net then
    v_pay_status := 'partial';
  else
    v_pay_status := 'paid';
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
    total_amount, discount_amount, net_amount, amount_paid, payment_method, payment_status, status,
    note, created_by, cashier_name, received_at, cash_amount, transfer_amount
  )
  values (
    p_tenant, branch, customer, order_no, receipt_no, paid_ts,
    p_data->>'customer_name', p_data->>'customer_phone', p_data->>'shoe_brand', p_data->>'shoe_model',
    p_data->>'shoe_color', coalesce(p_data->>'shoe_size', 'M'),
    gross, discount, net, paid_now, payment, v_pay_status,
    'received',
    p_data->>'notes', p_actor, v_cashier, received_at, cash, transfer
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
      gross, discount, net, cash, transfer, paid_now,
      case when v_pay_status = 'partial' then 'ค้างชำระ' else 'ชำระครบ' end,
      case when v_pay_status = 'partial' then 'มัดจำ ' || receipt_no else 'ใบเสร็จ ' || receipt_no end,
      v_cashier, now(), order_id, order_id
    );
  end if;

  result := jsonb_build_object(
    'id', order_id,
    'order_no', order_no,
    'receipt_no', receipt_no,
    'payment_status', v_pay_status,
    'amount_paid', paid_now,
    'cash_amount', cash,
    'transfer_amount', transfer,
    'cashier_name', v_cashier,
    'posted_to_books', payment <> 'unpaid',
    'replay', false
  );
  insert into rrs_private.commands values (p_tenant, 'order', p_request, p_actor, p_data, result, now());
  return result;
end;
$$;

-- อัปเกรด rrs_settle_service_order: รองรับรับชำระทั้ง unpaid และ partial (ยอดคงเหลือ) + mixed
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
  v_cashier text;
  prev_paid numeric := 0;
  remaining numeric := 0;
  add_cash numeric := 0;
  add_transfer numeric := 0;
  tot_cash numeric := 0;
  tot_transfer numeric := 0;
  final_method text;
  v_history jsonb;
begin
  a := rrs_private.service_actor(p_actor, p_tenant, array['admin', 'co_admin', 'staff', 'super_admin']);
  result := rrs_private.replay(p_tenant, p_actor, 'settle_order', p_request, p_data);
  if result is not null then
    return result;
  end if;

  payment := coalesce(p_data->>'payment_method', '');
  paid_date := (p_data->>'paid_date')::date;
  v_cashier := coalesce(nullif(btrim(p_data->>'cashier_name'), ''), a.display_name);

  if payment not in ('cash', 'transfer', 'credit', 'mixed') or paid_date is null then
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
  if ord.payment_status = 'paid' and ord.payment_method <> 'unpaid' then
    raise exception 'ใบงานนี้รับชำระเงินครบแล้ว' using errcode = '23514';
  end if;

  perform rrs_private.assert_open(p_tenant, paid_date::text);

  prev_paid := case when ord.payment_status = 'partial' then coalesce(ord.amount_paid, coalesce(ord.cash_amount, 0) + coalesce(ord.transfer_amount, 0)) else 0 end;
  remaining := greatest(0, coalesce(ord.net_amount, 0) - prev_paid);
  if remaining <= 0 then
    raise exception 'ไม่มียอดค้างชำระสำหรับใบงานนี้' using errcode = '23514';
  end if;

  if payment = 'mixed' then
    add_cash := rrs_private.money(coalesce((p_data->>'cash_amount')::numeric, 0));
    add_transfer := rrs_private.money(coalesce((p_data->>'transfer_amount')::numeric, 0));
    if add_cash <= 0 or add_transfer <= 0 or (add_cash + add_transfer) <> remaining then
      raise exception 'ยอดเงินสด + โอนต้องตรงกับยอดคงเหลือ' using errcode = '23514';
    end if;
  elsif payment = 'cash' then
    add_cash := remaining;
  else
    add_transfer := remaining;
  end if;

  tot_cash := (case when ord.payment_status = 'partial' then coalesce(ord.cash_amount, 0) else 0 end) + add_cash;
  tot_transfer := (case when ord.payment_status = 'partial' then coalesce(ord.transfer_amount, 0) else 0 end) + add_transfer;
  final_method := case when tot_cash > 0 and tot_transfer > 0 then 'mixed' else payment end;

  v_receipt_no := rrs_private.next_receipt_no(p_tenant, payment, paid_date);
  v_history := coalesce(ord.receipt_history, '[]'::jsonb);
  if ord.receipt_no is not null then
    v_history := v_history || jsonb_build_array(jsonb_build_object(
      'type', 'deposit',
      'receipt_no', ord.receipt_no,
      'payment_method', ord.payment_method,
      'cash_amount', coalesce(ord.cash_amount, 0),
      'transfer_amount', coalesce(ord.transfer_amount, 0),
      'recorded_at', ord.paid_at
    ));
  end if;

  update public.service_orders
  set
    payment_method = final_method,
    payment_status = 'paid',
    receipt_no = v_receipt_no,
    receipt_history = v_history,
    paid_at = now(),
    amount_paid = coalesce(ord.net_amount, 0),
    cash_amount = tot_cash,
    transfer_amount = tot_transfer,
    cashier_name = v_cashier,
    updated_at = now()
  where id = ord.id and tenant_id = p_tenant;

  if exists (
    select 1 from public.sc_sales where tenant_id = p_tenant and service_order_id = ord.id
  ) then
    update public.sc_sales
    set
      cash_amount = tot_cash,
      transfer_amount = tot_transfer,
      amount_paid = coalesce(ord.net_amount, 0),
      payment_status = 'ชำระครบ',
      extra_items = 'ใบเสร็จ ' || v_receipt_no || ' (อ้างอิง ' || ord.order_no || ')',
      recorded_by = v_cashier,
      last_updated = now(),
      version = coalesce(version, 1) + 1
    where tenant_id = p_tenant and service_order_id = ord.id;
  else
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
      tot_cash, tot_transfer, coalesce(ord.net_amount, 0),
      'ชำระครบ',
      'ใบเสร็จ ' || v_receipt_no || ' (อ้างอิง ' || ord.order_no || ')',
      v_cashier, now(), ord.id, ord.id
    );
  end if;

  result := jsonb_build_object(
    'id', ord.id,
    'order_no', ord.order_no,
    'receipt_no', v_receipt_no,
    'payment_method', final_method,
    'cash_amount', tot_cash,
    'transfer_amount', tot_transfer,
    'posted_to_books', true,
    'replay', false
  );
  insert into rrs_private.commands values (p_tenant, 'settle_order', p_request, p_actor, p_data, result, now());
  return result;
end;
$$;

-- ใหม่: สลับวิธีชำระเงินแบบ Atomic (Void เลขใบเสร็จเก่า -> ออกเลขใหม่ + อัปเดต sc_sales ไม่เกิดบิลซ้ำ)
create or replace function public.rrs_switch_order_payment_method(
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
  sale_row public.sc_sales%rowtype;
  result jsonb;
  new_payment text;
  new_cash numeric := 0;
  new_transfer numeric := 0;
  v_net numeric := 0;
  v_sale_date date;
  v_new_receipt text;
  v_reason text;
  v_cashier text;
  v_history jsonb;
begin
  a := rrs_private.service_actor(p_actor, p_tenant, array['admin', 'co_admin', 'staff', 'super_admin']);
  result := rrs_private.replay(p_tenant, p_actor, 'switch_payment', p_request, p_data);
  if result is not null then
    return result;
  end if;

  new_payment := coalesce(p_data->>'payment_method', '');
  v_reason := left(btrim(coalesce(p_data->>'reason', '')), 300);
  v_cashier := coalesce(nullif(btrim(p_data->>'cashier_name'), ''), a.display_name);

  if new_payment not in ('cash', 'transfer', 'credit', 'mixed') then
    raise exception 'วิธีชำระเงินใหม่ไม่ถูกต้อง' using errcode = '22023';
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
    raise exception 'ใบงานถูกยกเลิกแล้ว ไม่สามารถเปลี่ยนวิธีชำระเงินได้' using errcode = '23514';
  end if;
  if ord.payment_status <> 'paid' then
    raise exception 'ใบงานนี้ยังไม่ได้รับชำระครบ กรุณาใช้เมนูรับชำระเงินแทน' using errcode = '23514';
  end if;

  v_net := coalesce(ord.net_amount, 0);
  if new_payment = 'mixed' then
    new_cash := rrs_private.money(coalesce((p_data->>'cash_amount')::numeric, 0));
    new_transfer := rrs_private.money(coalesce((p_data->>'transfer_amount')::numeric, 0));
    if new_cash <= 0 or new_transfer <= 0 or (new_cash + new_transfer) <> v_net then
      raise exception 'ยอดจ่ายผสม (เงินสด + โอน) ต้องมากกว่า 0 ทั้งคู่และรวมเท่ากับยอดสุทธิ' using errcode = '23514';
    end if;
  elsif new_payment = 'cash' then
    new_cash := v_net;
  else
    new_transfer := v_net;
  end if;

  if ord.payment_method = new_payment
     and coalesce(ord.cash_amount, 0) = new_cash
     and coalesce(ord.transfer_amount, 0) = new_transfer then
    raise exception 'วิธีชำระเงินและยอดเงินเหมือนเดิม ไม่จำเป็นต้องแก้ไข' using errcode = '23514';
  end if;

  select * into sale_row
  from public.sc_sales
  where tenant_id = p_tenant and service_order_id = ord.id
  for update;

  v_sale_date := coalesce(sale_row.date, (coalesce(ord.paid_at, ord.received_at) at time zone 'Asia/Bangkok')::date);
  perform rrs_private.assert_open(p_tenant, v_sale_date::text);

  v_new_receipt := rrs_private.next_receipt_no(p_tenant, new_payment, v_sale_date);
  v_history := coalesce(ord.receipt_history, '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
    'type', 'voided_switch',
    'receipt_no', ord.receipt_no,
    'payment_method', ord.payment_method,
    'cash_amount', coalesce(ord.cash_amount, 0),
    'transfer_amount', coalesce(ord.transfer_amount, 0),
    'voided_at', now(),
    'voided_by', v_cashier,
    'reason', nullif(v_reason, '')
  ));

  update public.service_orders
  set
    payment_method = new_payment,
    receipt_no = v_new_receipt,
    receipt_history = v_history,
    cash_amount = new_cash,
    transfer_amount = new_transfer,
    updated_at = now()
  where id = ord.id and tenant_id = p_tenant;

  if sale_row.id is not null then
    update public.sc_sales
    set
      cash_amount = new_cash,
      transfer_amount = new_transfer,
      extra_items = 'ใบเสร็จ ' || v_new_receipt || ' (แก้จาก ' || coalesce(ord.receipt_no, ord.order_no) || ')',
      recorded_by = v_cashier,
      last_updated = now(),
      version = coalesce(version, 1) + 1
    where id = sale_row.id and tenant_id = p_tenant;
  end if;

  result := jsonb_build_object(
    'id', ord.id,
    'old_receipt_no', ord.receipt_no,
    'receipt_no', v_new_receipt,
    'payment_method', new_payment,
    'cash_amount', new_cash,
    'transfer_amount', new_transfer,
    'receipt_history', v_history,
    'replay', false
  );
  insert into rrs_private.commands values (p_tenant, 'switch_payment', p_request, p_actor, p_data, result, now());
  return result;
end;
$$;

-- ── 2) sc_cash_shift_outs: เงินสดจ่ายออกย่อยหน้าร้าน (เชื่อมปิดกะ + /expenses) ─
create table if not exists public.sc_cash_shift_outs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  branch_id uuid not null references public.inv_branches(id) on delete cascade,
  shift_id uuid null references public.sc_cash_shifts(id) on delete set null,
  out_date date not null,
  category_key text not null check (length(btrim(category_key)) between 1 and 80),
  title text not null check (length(btrim(title)) between 1 and 300),
  amount numeric(12,2) not null check (amount > 0 and amount < 10000000),
  slip_url text null check (
    slip_url is null or (length(slip_url) <= 500 and slip_url ~ '^https://')
  ),
  expense_entry_id bigint null,
  opex_id bigint null,
  created_by uuid references public.profiles(id),
  created_by_name text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists sc_cash_shift_outs_branch_date_idx
  on public.sc_cash_shift_outs (tenant_id, branch_id, out_date desc, created_at desc);

alter table public.sc_cash_shift_outs enable row level security;
revoke all on public.sc_cash_shift_outs from public, anon, authenticated;
grant select on public.sc_cash_shift_outs to authenticated;
grant all on public.sc_cash_shift_outs to service_role;

drop policy if exists sc_cash_shift_outs_select on public.sc_cash_shift_outs;
create policy sc_cash_shift_outs_select on public.sc_cash_shift_outs
  for select to authenticated
  using (public.fn_can_access_branch(branch_id));

-- ── 3) inv_capital_movements: เพิ่มหมวดเงินยืม/คืนกรรมการ + via_account ───
do $$
declare
  c record;
begin
  for c in
    select conname
    from pg_constraint
    where conrelid = 'public.inv_capital_movements'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) like '%capital_in%'
  loop
    execute format('alter table public.inv_capital_movements drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.inv_capital_movements
  add constraint inv_capital_movements_category_check
  check (
    category in (
      'capital_in',
      'director_loan_repay',
      'other_in',
      'reimburse_partner',
      'intercompany_pay',
      'operating_pay',
      'director_loan_out',
      'other_out'
    )
  );

alter table public.inv_capital_movements
  add column if not exists via_account text null
  check (via_account is null or length(btrim(via_account)) between 1 and 120);

-- ── 4) customers: ประวัติลูกค้าเดิม + แท็ก + ภาษาที่ต้องการ (TH/EN) ─────────
alter table public.customers
  add column if not exists legacy_visits integer not null default 0 check (legacy_visits >= 0);

alter table public.customers
  add column if not exists legacy_spent numeric(12,2) not null default 0 check (legacy_spent >= 0);

alter table public.customers
  add column if not exists legacy_last_visit date null;

alter table public.customers
  add column if not exists customer_tag text null check (customer_tag is null or length(btrim(customer_tag)) <= 60);

alter table public.customers
  add column if not exists preferred_lang text not null default 'th' check (preferred_lang in ('th', 'en'));

-- ── 5) sc_cashier_pins: สลับชื่อพนักงานหน้า POS ด้วย PIN 4 หลัก ───────────
create table if not exists public.sc_cashier_pins (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  branch_id uuid not null references public.inv_branches(id) on delete cascade,
  profile_id uuid null references public.profiles(id) on delete set null,
  display_name text not null check (length(btrim(display_name)) between 1 and 80),
  pin_hash text not null check (length(pin_hash) between 32 and 128),
  is_active boolean not null default true,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists sc_cashier_pins_branch_name_uidx
  on public.sc_cashier_pins (tenant_id, branch_id, lower(display_name));

alter table public.sc_cashier_pins enable row level security;
revoke all on public.sc_cashier_pins from public, anon, authenticated;
grant all on public.sc_cashier_pins to service_role;

-- ── 6) ล็อกเจ้าของฟังก์ชันและสิทธิ์ execute เฉพาะ service_role ───────────────
do $$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as signature
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where (n.nspname = 'public' and p.proname in (
            'rrs_create_service_order',
            'rrs_settle_service_order',
            'rrs_switch_order_payment_method'
          ))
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
