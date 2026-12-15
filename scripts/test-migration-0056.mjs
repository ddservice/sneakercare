import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const m0047 = fs.readFileSync('supabase/migrations/0047_purchase_receipts.sql', 'utf8');
const m0056 = fs.readFileSync('supabase/migrations/0056_purchase_management_and_branch_access.sql', 'utf8');
const baseline = fs.readFileSync('supabase/migrations/0001_init.sql', 'utf8');
const stockTrigger = baseline.match(/create or replace function fn_apply_stock_transaction\(\)[\s\S]*?\$\$ language plpgsql security definer;/)[0];
const auditTrigger = baseline.match(/create or replace function fn_write_audit_log\(\)[\s\S]*?\$\$ language plpgsql security definer;/)[0];

const ids = Array.from({ length: 10 }, (_, i) => `00000000-0000-0000-0000-${String(i + 1).padStart(12, '0')}`);
const [tenant, otherTenant, branch, otherBranch, admin, co, staff, superAdmin, item, otherItem] = ids;
const key = (n) => `22222222-0000-0000-0000-${String(n).padStart(12, '0')}`;

for (const prefixed of [false, true]) {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated;
      create schema auth;
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid',true),'')::uuid $$;
      grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated;
      create table tenants(id uuid primary key);
      insert into tenants values ('${tenant}'),('${otherTenant}');
      create table profiles(id uuid primary key, role text, tenant_id uuid, branch_id uuid, is_active boolean default true);
      insert into profiles values
        ('${admin}','admin','${tenant}',null,true),
        ('${co}','co_admin','${tenant}','${branch}',true),
        ('${staff}','staff','${tenant}','${branch}',true),
        ('${superAdmin}','super_admin',null,null,true);
      create table branches(id uuid primary key,tenant_id uuid,is_active boolean default true);
      insert into branches values ('${branch}','${tenant}',true),('${otherBranch}','${otherTenant}',true);
      create table user_branch_access(user_id uuid, branch_id uuid, primary key (user_id, branch_id));
      create table items(id uuid primary key default gen_random_uuid(),sku text unique,name text,category text,base_unit text,purchase_unit text,
        purchase_unit_qty numeric, item_type text,default_min_stock_level numeric default 0,tenant_id uuid,is_active boolean default true);
      insert into items values
        ('${item}','STK-001','ออกซี่ แว็กส์','น้ำยา/เคมีภัณฑ์ซัก','ขวด','ลัง',24,'consumable',2,'${tenant}',true),
        ('${otherItem}',null,'สินค้าสาขาอื่น','อุปกรณ์','ชิ้น','ชิ้น',1,'inventory',0,'${otherTenant}',true);
      create table item_stock(item_id uuid,branch_id uuid,current_qty numeric(14,3),avg_unit_cost numeric(14,4),min_stock_level numeric,updated_at timestamptz,unique(item_id,branch_id));
      create table stock_transactions(id uuid primary key default gen_random_uuid(),item_id uuid references items(id),branch_id uuid references branches(id),tenant_id uuid,
        txn_type text,status text default 'approved',quantity_delta numeric(14,3),unit_cost_snapshot numeric(14,4),
        total_cost numeric(14,2) generated always as (abs(quantity_delta)*unit_cost_snapshot) stored,
        reference_type text,reference_note text,performed_by uuid,created_at timestamptz default now());
      create type audit_action as enum ('INSERT','UPDATE','DELETE');
      create table audit_logs(table_name text,record_id text,action audit_action,performed_by uuid,before_data jsonb,after_data jsonb,reason text);
      ${stockTrigger}
      ${auditTrigger}
      alter function fn_apply_stock_transaction() set search_path = public, pg_temp;
      alter function fn_write_audit_log() set search_path = public, pg_temp;
      create trigger apply_stock before insert on stock_transactions for each row execute function fn_apply_stock_transaction();
      create trigger audit_stock after insert on stock_transactions for each row execute function fn_write_audit_log();
      create function public.fn_user_can_access_branch(p_user uuid, p_branch uuid) returns boolean language plpgsql stable security definer as $$
      declare p record; has_explicit boolean; begin
        select * into p from public.profiles where id = p_user and coalesce(is_active, true);
        if not found then return false; end if;
        if p.role = 'super_admin' then return exists (select 1 from public.branches where id = p_branch); end if;
        select exists(select 1 from public.user_branch_access where user_id = p.id) into has_explicit;
        if has_explicit then
          return exists(select 1 from public.user_branch_access where user_id = p.id and branch_id = p_branch);
        end if;
        if p.role = 'admin' then return exists(select 1 from public.branches where id = p_branch and tenant_id = p.tenant_id); end if;
        return p.branch_id = p_branch;
      end $$;
      alter table profiles enable row level security;
      alter table branches enable row level security;
      alter table items enable row level security;
      alter table item_stock enable row level security;
      alter table stock_transactions enable row level security;
    `);
    if (prefixed) {
      for (const n of ['items', 'branches', 'stock_transactions', 'item_stock']) {
        await db.exec(`alter table ${n} rename to inv_${n}; create view ${n} as select * from inv_${n};`);
      }
      await db.exec(stockTrigger.replace(/\bitem_stock\b/g, 'inv_item_stock').replace(/\bitems\b/g, 'inv_items'));
      await db.exec('alter function fn_apply_stock_transaction() set search_path = public, pg_temp;');
    }

    await db.exec(m0047);
    await db.exec(m0056);
    await db.exec(m0056); // Idempotent re-apply.

    // 1. Per-tenant SKU uniqueness allows STK-001 in otherTenant without colliding with tenant.
    await db.query(`update items set sku = 'STK-001' where id = $1`, [otherItem]);
    await assert.rejects(
      db.query(`insert into items(sku,name,category,base_unit,purchase_unit,purchase_unit_qty,item_type,tenant_id) values ('stk-001','ซ้ำ','น้ำยา','ขวด','ขวด',1,'consumable',$1)`, [tenant])
    );

    const as = async (uid) => {
      await db.exec('reset role');
      await db.query(`select set_config('test.uid',$1,false),set_config('request.jwt.claim.sub',$1,false)`, [uid ?? '']);
      await db.exec('set role authenticated');
    };

    const payload = {
      item_id: item,
      purchase_date: '2026-10-01',
      supplier_name: 'Peerapat Official',
      purchase_unit: 'ลัง',
      purchase_qty: 1,
      units_per_pack: 24,
      goods_amount: 2048,
      shipping_amount: 0,
      discount_amount: 532,
      reference_note: 'TH260652651874U | จัดส่งสำเร็จ',
    };

    await as(superAdmin);
    const { rows: [{ id: receiptId }] } = await db.query(
      `select public.inv_fn_receive_purchase($1,$2,$3::jsonb) id`,
      [branch, key(1), JSON.stringify(payload)]
    );

    // 2. Enriched history includes item_sku & item_category.
    const hist = await db.query(`select public.inv_fn_purchase_history($1,'2026-01-01','2026-12-31') data`, [branch]);
    assert.equal(hist.rows[0].data[0].item_sku, 'STK-001');
    assert.equal(hist.rows[0].data[0].item_category, 'น้ำยา/เคมีภัณฑ์ซัก');

    // 3. Explicit branch grant via user_branch_access allows admin to read/write otherBranch.
    await as(admin);
    await assert.rejects(db.query(`select public.inv_fn_purchase_history($1,'2026-01-01','2026-12-31')`, [otherBranch]), /ไม่มีสิทธิ์/);
    await db.exec('reset role');
    await db.query(`insert into user_branch_access values ($1,$2),($1,$3)`, [admin, branch, otherBranch]);
    await as(admin);
    const otherHist = await db.query(`select public.inv_fn_purchase_history($1,'2026-01-01','2026-12-31') data`, [otherBranch]);
    assert.deepEqual(otherHist.rows[0].data, []);

    // 4. Non-super-admin CANNOT update or delete purchase receipts.
    await assert.rejects(
      db.query(`select public.inv_fn_update_purchase_receipt($1,$2::jsonb)`, [receiptId, JSON.stringify({ supplier_name: 'Hack' })]),
      /เฉพาะ Super Admin/
    );
    await assert.rejects(
      db.query(`select public.inv_fn_delete_purchase_receipt($1,'test')`, [receiptId]),
      /เฉพาะ Super Admin/
    );

    // 5. Direct table UPDATE/DELETE still blocked even as owner.
    await db.exec('reset role');
    await assert.rejects(db.exec(`update inv_purchase_receipts set supplier_name='raw'`), /แก้ไขหรือลบไม่ได้/);
    await assert.rejects(db.exec(`delete from inv_purchase_receipts`), /แก้ไขหรือลบไม่ได้/);

    // 6. Super Admin CAN update receipt and stock + avg_unit_cost + audit_logs update atomically.
    await as(superAdmin);
    const upd = await db.query(
      `select public.inv_fn_update_purchase_receipt($1,$2::jsonb) data`,
      [receiptId, JSON.stringify({ supplier_name: 'Peerapat Official (Edited)', pack_count: 2, units_per_pack: 24, goods_amount: 4000, shipping_amount: 0, discount_amount: 400, reference_note: 'TH999 | จัดส่งสำเร็จ' })]
    );
    assert.equal(upd.rows[0].data.paid_amount, 3600);
    assert.equal(upd.rows[0].data.base_quantity, 48);

    await db.exec('reset role');
    const stockAfterUpd = (await db.query(`select current_qty, avg_unit_cost from item_stock where item_id=$1 and branch_id=$2`, [item, branch])).rows[0];
    assert.equal(Number(stockAfterUpd.current_qty), 48);
    assert.equal(Number(stockAfterUpd.avg_unit_cost), 75);

    // 7. Super Admin CAN delete receipt and stock reverses cleanly + audit log records DELETE.
    await as(superAdmin);
    const del = await db.query(`select public.inv_fn_delete_purchase_receipt($1,'ทดสอบลบ') data`, [receiptId]);
    assert.equal(del.rows[0].data.deleted_id, receiptId);
    assert.equal(Number(del.rows[0].data.new_qty), 0);

    await db.exec('reset role');
    const audits = (await db.query(`select action::text from audit_logs where table_name='inv_purchase_receipts' order by action`)).rows.map((r) => r.action);
    assert.ok(audits.includes('INSERT') && audits.includes('UPDATE') && audits.includes('DELETE'));

    console.log(`0056 ${prefixed ? 'inv_* + views' : 'legacy tables'}: per-tenant SKU, branch access, super_admin edit/delete + stock sync + audit PASS`);
  } finally {
    await db.close();
  }
}
