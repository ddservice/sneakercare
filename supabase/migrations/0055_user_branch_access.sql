-- ════════════════════════════════════════════════════════════════════════
--  0055_user_branch_access.sql
--  Super Admin กำหนดสิทธิ์รายสาขาต่อผู้ใช้ (1 หรือหลายสาขา ข้ามกิจการได้)
--
--  หลักการความปลอดภัย (fail-closed + backward compatible):
--    • ผู้ใช้ที่ยังไม่มีแถวใน public.user_branch_access จะใช้สิทธิ์เดิมตาม
--      profiles.tenant_id / profiles.branch_id ทุกประการ (ไม่กระทบผู้ใช้เดิม)
--    • เมื่อ super_admin กำหนดแถวใน public.user_branch_access ให้ผู้ใช้ใดแล้ว
--      ตารางนี้จะเป็นรายการสาขาทั้งหมดที่ผู้ใช้นั้นมีสิทธิ์เห็นและเข้าถึงได้จริง
--    • ปิด INSERT/UPDATE/DELETE จาก public/anon/authenticated ทั้งหมด
--      เขียนได้เฉพาะ service_role ผ่าน Server Action ของ super_admin เท่านั้น
-- ════════════════════════════════════════════════════════════════════════

create table if not exists public.user_branch_access (
  user_id    uuid not null references public.profiles(id) on delete cascade,
  branch_id  uuid not null references public.inv_branches(id) on delete cascade,
  granted_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (user_id, branch_id)
);

create index if not exists idx_user_branch_access_branch
  on public.user_branch_access(branch_id);

alter table public.user_branch_access enable row level security;
revoke all on public.user_branch_access from public, anon, authenticated;
grant select on public.user_branch_access to authenticated;
grant select on public.user_branch_access to rrs_command_owner;
grant select on public.inv_branches to rrs_command_owner;
grant select on public.profiles to rrs_command_owner;

drop policy if exists user_branch_access_select on public.user_branch_access;
create policy user_branch_access_select
  on public.user_branch_access
  for select
  to authenticated
  using (
    user_id = rrs_private.actor_uid()
    or public.inv_fn_current_role() = 'super_admin'
  );

-- ── 1. Helper ตรวจสิทธิ์เข้าถึงสาขา / กิจการ (รองรับทั้งค่าเริ่มต้นและสิทธิ์ที่ super_admin กำหนด) ──
create or replace function public.fn_user_can_access_branch(p_user uuid, p_branch uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  p public.profiles%rowtype;
  role_norm text;
  has_explicit boolean;
begin
  if p_user is null or p_branch is null then
    return false;
  end if;

  select * into p
  from public.profiles
  where id = p_user and coalesce(is_active, true);
  if not found then
    return false;
  end if;

  role_norm := replace(coalesce(p.role::text, ''), '-', '_');
  if role_norm = 'super_admin' then
    return exists (
      select 1 from public.inv_branches b
      where b.id = p_branch
    );
  end if;

  select exists (
    select 1 from public.user_branch_access uba
    where uba.user_id = p.id
  ) into has_explicit;

  if has_explicit then
    return exists (
      select 1
      from public.user_branch_access uba
      join public.inv_branches b on b.id = uba.branch_id
      where uba.user_id = p.id
        and uba.branch_id = p_branch
        and coalesce(b.is_active, true)
    );
  end if;

  if role_norm = 'admin' then
    return exists (
      select 1 from public.inv_branches b
      where b.id = p_branch
        and b.tenant_id = p.tenant_id
        and coalesce(b.is_active, true)
    );
  end if;

  return p.branch_id = p_branch and exists (
    select 1 from public.inv_branches b
    where b.id = p_branch
      and b.tenant_id = p.tenant_id
      and coalesce(b.is_active, true)
  );
end;
$$;

create or replace function public.fn_user_can_access_tenant(p_user uuid, p_tenant uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  p public.profiles%rowtype;
  role_norm text;
  has_explicit boolean;
begin
  if p_user is null or p_tenant is null then
    return false;
  end if;

  select * into p
  from public.profiles
  where id = p_user and coalesce(is_active, true);
  if not found then
    return false;
  end if;

  role_norm := replace(coalesce(p.role::text, ''), '-', '_');
  if role_norm = 'super_admin' then
    return true;
  end if;

  select exists (
    select 1 from public.user_branch_access uba
    where uba.user_id = p.id
  ) into has_explicit;

  if has_explicit then
    return exists (
      select 1
      from public.user_branch_access uba
      join public.inv_branches b on b.id = uba.branch_id
      where uba.user_id = p.id
        and b.tenant_id = p_tenant
        and coalesce(b.is_active, true)
    );
  end if;

  return p.tenant_id = p_tenant;
end;
$$;

create or replace function public.fn_can_access_branch(p_branch uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.fn_user_can_access_branch(rrs_private.actor_uid(), p_branch);
$$;

create or replace function public.fn_can_access_tenant(p_tenant uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.fn_user_can_access_tenant(rrs_private.actor_uid(), p_tenant);
$$;

revoke all on function public.fn_user_can_access_branch(uuid, uuid) from public, anon;
revoke all on function public.fn_user_can_access_tenant(uuid, uuid) from public, anon;
revoke all on function public.fn_can_access_branch(uuid) from public, anon;
revoke all on function public.fn_can_access_tenant(uuid) from public, anon;
grant execute on function public.fn_user_can_access_branch(uuid, uuid) to authenticated, service_role, rrs_command_owner;
grant execute on function public.fn_user_can_access_tenant(uuid, uuid) to authenticated, service_role, rrs_command_owner;
grant execute on function public.fn_can_access_branch(uuid) to authenticated, service_role, rrs_command_owner;
grant execute on function public.fn_can_access_tenant(uuid) to authenticated, service_role, rrs_command_owner;

-- ── 2. อัปเดต service_actor / assert_actor / assert_inventory_scope / rrs_read_sales / rrs_set_order_status ──
create or replace function rrs_private.service_actor(p_actor uuid, p_tenant uuid, p_roles text[])
returns public.profiles language plpgsql security definer set search_path = '' as $$
declare a public.profiles%rowtype;
begin
  if current_setting('role', true) is distinct from 'service_role' then
    raise exception 'Server command only' using errcode = '42501';
  end if;
  select * into a from public.profiles where id = p_actor and is_active;
  if not found or p_tenant is null
    or not (replace(a.role::text, '-', '_') = any(p_roles))
    or not public.fn_user_can_access_tenant(a.id, p_tenant) then
    raise exception 'ไม่มีสิทธิ์ทำรายการของกิจการนี้' using errcode = '42501';
  end if;
  return a;
end $$;
alter function rrs_private.service_actor(uuid, uuid, text[]) owner to rrs_command_owner;
revoke all on function rrs_private.service_actor(uuid, uuid, text[]) from public, anon, authenticated;

create or replace function rrs_private.assert_actor(p_tenant uuid, p_roles text[])
returns uuid language plpgsql security definer set search_path = '' as $$
declare a public.profiles%rowtype;
begin
  if rrs_private.actor_uid() is null then raise exception 'กรุณาเข้าสู่ระบบ' using errcode = '42501'; end if;
  select * into a from public.profiles where id = rrs_private.actor_uid() and is_active;
  if not found or p_tenant is null
    or not (replace(a.role::text, '-', '_') = any(p_roles))
    or not public.fn_user_can_access_tenant(a.id, p_tenant) then
    raise exception 'ไม่มีสิทธิ์ทำรายการของกิจการนี้' using errcode = '42501';
  end if;
  return a.id;
end $$;
revoke all on function rrs_private.assert_actor(uuid, text[]) from public, anon, authenticated;

create or replace function rrs_private.assert_inventory_scope(p_item uuid, p_branch uuid, p_roles text[])
returns void language plpgsql security definer set search_path = '' as $$
declare t uuid; a public.profiles%rowtype;
begin
  select tenant_id into t from public.inv_branches where id = p_branch and is_active;
  perform rrs_private.assert_actor(t, p_roles);
  select * into a from public.profiles where id = rrs_private.actor_uid();
  if not public.fn_user_can_access_branch(a.id, p_branch) then
    raise exception 'ไม่มีสิทธิ์สาขานี้' using errcode = '42501';
  end if;
  if not exists(select 1 from public.items where id = p_item and tenant_id = t and is_active) then
    raise exception 'สินค้าไม่ตรงกับกิจการของสาขา' using errcode = '42501';
  end if;
end $$;
revoke all on function rrs_private.assert_inventory_scope(uuid, uuid, text[]) from public, anon, authenticated;

create or replace function public.rrs_read_sales(p_actor uuid, p_tenant uuid, p_limit integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare a public.profiles%rowtype; t uuid; result jsonb;
begin
  select coalesce(p_tenant, tenant_id, (select id from public.tenants order by id limit 1))
    into t from public.profiles where id = p_actor;
  a := rrs_private.service_actor(p_actor, t, array['admin', 'co_admin', 'staff', 'super_admin']);
  if p_tenant is null and a.role::text <> 'super_admin' then t := a.tenant_id; else t := p_tenant; end if;
  if p_limit is null or p_limit not between 1 and 1000 then raise exception 'จำนวนรายการไม่ถูกต้อง'; end if;
  select coalesce(jsonb_agg(x.row order by x.date desc, x.id desc), '[]'::jsonb) into result from (
    select s.date, s.id, to_jsonb(s) || jsonb_build_object(
      'payments', coalesce((
        select jsonb_agg(to_jsonb(p) order by p.created_at desc, p.id desc)
        from public.sc_payments p
        where p.tenant_id = s.tenant_id
          and (p.sale_id = s.id or (p.sale_id is null and p.sale_date = s.date
            and (select count(*) from public.sc_sales n where n.tenant_id = s.tenant_id and n.date = s.date) = 1))
      ), '[]'::jsonb),
      'legacy_unallocated', case
        when (select count(*) from public.sc_sales n where n.tenant_id = s.tenant_id and n.date = s.date) > 1
        then (select coalesce(sum(p.amount), 0) from public.sc_payments p where p.tenant_id = s.tenant_id and p.sale_date = s.date and p.sale_id is null)
        else 0
      end
    ) row
    from public.sc_sales s
    where t is null or s.tenant_id = t
    order by s.date desc, s.id desc
    limit p_limit
  ) x;
  return jsonb_build_object('rows', result);
end $$;
alter function public.rrs_read_sales(uuid, uuid, integer) owner to rrs_command_owner;
revoke all on function public.rrs_read_sales(uuid, uuid, integer) from public, anon, authenticated;
grant execute on function public.rrs_read_sales(uuid, uuid, integer) to service_role;

create or replace function public.rrs_set_order_status(p_actor uuid, p_tenant uuid, p_id uuid, p_status text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare a public.profiles%rowtype; old public.service_orders%rowtype;
begin
  a := rrs_private.service_actor(p_actor, p_tenant, array['admin', 'co_admin', 'staff', 'super_admin']);
  select * into old from public.service_orders where id = p_id and tenant_id = p_tenant for update;
  if not found or not public.fn_user_can_access_branch(a.id, old.branch_id) then
    raise exception 'ไม่มีสิทธิ์ใบรับงานนี้' using errcode = '42501';
  end if;
  if p_status is null or p_status not in ('received', 'in_progress', 'ready', 'delivered', 'cancelled') then
    raise exception 'สถานะไม่ถูกต้อง';
  end if;
  if old.status::text = p_status then return jsonb_build_object('replay', true); end if;
  if old.status::text in ('cancelled', 'delivered') then
    raise exception 'งานปิดแล้ว กรุณาให้ผู้ดูแลตรวจสอบก่อนเปลี่ยนสถานะ';
  end if;
  update public.service_orders
    set status = p_status,
        completed_at = case when p_status = 'ready' then now() else completed_at end,
        delivered_at = case when p_status = 'delivered' then now() else delivered_at end,
        updated_at = now()
    where id = old.id;
  return jsonb_build_object('replay', false, 'accounting_review', p_status = 'cancelled' and old.payment_status = 'paid');
end $$;
alter function public.rrs_set_order_status(uuid, uuid, uuid, text) owner to rrs_command_owner;
revoke all on function public.rrs_set_order_status(uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.rrs_set_order_status(uuid, uuid, uuid, text) to service_role;

-- ── 3. อัปเดต RLS ของ inv_branches ให้กรองด้วย fn_can_access_branch(id) ──
drop policy if exists inv_p_branches_select on public.inv_branches;
create policy inv_p_branches_select
  on public.inv_branches
  for select
  to authenticated
  using (public.fn_can_access_branch(id));

-- ── 4. อัปเดต SELECT policies ของตารางข้อมูลกิจการให้รองรับผู้ใช้ที่ได้รับสิทธิ์หลายสาขา ──
-- แก้เฉพาะ policy ที่ใช้ `tenant_id = fn_current_tenant()` โดยคงเงื่อนไข role และ WITH CHECK เดิมครบทุกตัว
do $$
declare
  pol record;
  new_qual text;
  new_check text;
  roles_sql text;
  stmt text;
begin
  for pol in
    select schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
    from pg_policies
    where schemaname = 'public'
      and tablename in (
        'sc_sales', 'sc_payments', 'sc_opex', 'sc_expense_entries',
        'sc_employees', 'sc_payslips', 'sc_settings', 'sc_receipt_posts',
        'sc_wht_payees', 'sc_wht_certificates', 'service_orders', 'services',
        'inv_items', 'inv_item_stock', 'inv_stock_transactions',
        'inv_suppliers', 'inv_audit_logs', 'staff_daily_stats'
      )
      and (
        coalesce(qual, '') like '%fn_current_tenant()%'
        or coalesce(with_check, '') like '%fn_current_tenant()%'
      )
  loop
    new_qual := pol.qual;
    new_check := pol.with_check;

    if new_qual is not null then
      new_qual := regexp_replace(new_qual, '((?:[a-z_][a-z0-9_]*\.)?tenant_id)\s*=\s*(?:public\.)?fn_current_tenant\(\)', 'public.fn_can_access_tenant(\1)', 'g');
      new_qual := regexp_replace(new_qual, '((?:[a-z_][a-z0-9_]*\.)?branch_id)\s*=\s*(?:public\.)?inv_fn_current_branch\(\)', 'public.fn_can_access_branch(\1)', 'g');
    end if;
    if new_check is not null then
      new_check := regexp_replace(new_check, '((?:[a-z_][a-z0-9_]*\.)?tenant_id)\s*=\s*(?:public\.)?fn_current_tenant\(\)', 'public.fn_can_access_tenant(\1)', 'g');
      new_check := regexp_replace(new_check, '((?:[a-z_][a-z0-9_]*\.)?branch_id)\s*=\s*(?:public\.)?inv_fn_current_branch\(\)', 'public.fn_can_access_branch(\1)', 'g');
    end if;

    if new_qual is not distinct from pol.qual and new_check is not distinct from pol.with_check then
      continue;
    end if;

    select string_agg(quote_ident(r), ', ') into roles_sql from unnest(pol.roles) as r;
    execute format('drop policy if exists %I on %I.%I', pol.policyname, pol.schemaname, pol.tablename);

    stmt := format(
      'create policy %I on %I.%I as %s for %s to %s',
      pol.policyname, pol.schemaname, pol.tablename,
      pol.permissive, pol.cmd, roles_sql
    );
    if new_qual is not null then
      stmt := stmt || ' using (' || new_qual || ')';
    end if;
    if new_check is not null then
      stmt := stmt || ' with check (' || new_check || ')';
    end if;
    execute stmt;
  end loop;
end $$;

-- ── 5. อัปเดต staff-safe inventory views ให้ใช้ fn_can_access_branch (ยังคง security_invoker=false) ──
do $$
declare
  v text;
  def text;
begin
  for v in
    select c.relname
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind = 'v'
      and c.relname in ('inv_v_item_stock', 'inv_v_low_stock', 'v_item_stock', 'v_low_stock')
      and coalesce(c.reloptions::text, '') ~ 'security_invoker=(false|off)'
  loop
    if coalesce(obj_description(('public.' || v)::regclass, 'pg_class'), '') like '%rrs_security_0055%' then
      continue;
    end if;
    def := rtrim(pg_get_viewdef(('public.' || v)::regclass, true), '; ' || chr(10) || chr(13));
    def := regexp_replace(def, '((?:[a-z_][a-z0-9_]*\.)?branch_id)\s*=\s*(?:public\.)?inv_fn_current_branch\(\)', 'public.fn_can_access_branch(\1)', 'g');
    def := regexp_replace(def, '([a-z_][a-z0-9_]*)\.tenant_id\s*=\s*(?:public\.)?fn_current_tenant\(\)', 'public.fn_can_access_branch(\1.id)', 'g');
    execute format('create or replace view public.%I with (security_invoker=false) as %s', v, def);
    execute format('revoke all on public.%I from anon', v);
    execute format(
      'comment on view public.%I is %L',
      v,
      coalesce(obj_description(('public.' || v)::regclass, 'pg_class'), '') || ' rrs_security_0055 branch access'
    );
  end loop;
end $$;
