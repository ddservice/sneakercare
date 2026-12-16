import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const m0060 = fs.readFileSync('supabase/migrations/0060_service_order_due_date.sql', 'utf8');

const db = new PGlite();
try {
  await db.exec(`
    create table public.service_orders (
      id uuid primary key default gen_random_uuid(),
      tenant_id uuid not null default gen_random_uuid(),
      order_no text not null,
      status text not null default 'received'
    );
    insert into public.service_orders (order_no) values ('SC-20261216-000001');
  `);

  await db.exec(m0060);
  await db.exec(m0060); // Idempotent re-apply

  await db.query(
    `update public.service_orders set due_date = '2026-12-19' where order_no = 'SC-20261216-000001'`
  );
  const { rows } = await db.query(
    `select due_date::text as due_date from public.service_orders where order_no = 'SC-20261216-000001'`
  );
  assert.equal(rows[0].due_date, '2026-12-19');

  const idx = await db.query(
    `select indexname from pg_indexes where schemaname = 'public' and indexname = 'service_orders_tenant_status_due_idx'`
  );
  assert.equal(idx.rows.length, 1);

  console.log('0060 service_order_due_date: due_date column & priority index PASS');
} finally {
  await db.close();
}
