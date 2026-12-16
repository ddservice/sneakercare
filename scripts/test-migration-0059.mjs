import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const m0059 = fs.readFileSync('supabase/migrations/0059_service_order_photos_and_tracking.sql', 'utf8');

const db = new PGlite();
try {
  await db.exec(`
    create table public.service_orders (
      id uuid primary key default gen_random_uuid(),
      tenant_id uuid not null default gen_random_uuid(),
      order_no text not null,
      customer_name text not null,
      customer_phone text not null,
      status text not null default 'received'
    );
    insert into public.service_orders (order_no, customer_name, customer_phone)
    values ('SC-20261216-000001', 'ลูกค้าเดิม', '0812345678');
  `);

  await db.exec(m0059);
  await db.exec(m0059); // Idempotent re-apply.

  // Existing row automatically receives a unique UUID public_token and empty arrays
  const { rows } = await db.query(
    `select public_token, before_photos, after_photos from public.service_orders where order_no = 'SC-20261216-000001'`
  );
  assert.match(String(rows[0].public_token), /^[0-9a-f-]{36}$/i);
  assert.deepEqual(rows[0].before_photos, []);
  assert.deepEqual(rows[0].after_photos, []);

  // Storing valid photo URL arrays succeeds
  await db.query(
    `update public.service_orders
     set before_photos = '["https://example.supabase.co/storage/v1/object/public/shop-assets/t/before.webp"]'::jsonb,
         after_photos  = '["https://example.supabase.co/storage/v1/object/public/shop-assets/t/after.webp"]'::jsonb
     where order_no = 'SC-20261216-000001'`
  );

  // Non-array JSONB must be rejected by check constraints
  await assert.rejects(
    db.query(`update public.service_orders set before_photos = '{"bad":true}'::jsonb where order_no = 'SC-20261216-000001'`)
  );
  await assert.rejects(
    db.query(`update public.service_orders set after_photos = '"bad"'::jsonb where order_no = 'SC-20261216-000001'`)
  );

  // Duplicate public_token must be rejected by unique index
  await assert.rejects(
    db.query(
      `insert into public.service_orders (order_no, customer_name, customer_phone, public_token)
       values ('SC-20261216-000002', 'ลูกค้าใหม่', '0899999999', $1)`,
      [rows[0].public_token]
    )
  );

  console.log('0059 service_order_photos_and_tracking: public_token, before/after JSONB constraints & unique index PASS');
} finally {
  await db.close();
}
