import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const m0058 = fs.readFileSync('supabase/migrations/0058_inventory_item_image_and_condition.sql', 'utf8');

for (const prefixed of [false, true]) {
  const db = new PGlite();
  try {
    await db.exec(`
      create table ${prefixed ? 'inv_items' : 'items'} (
        id uuid primary key default gen_random_uuid(),
        sku text,
        name text not null,
        item_type text not null,
        category text not null,
        base_unit text not null,
        purchase_unit text not null,
        purchase_unit_qty numeric not null default 1,
        default_min_stock_level numeric not null default 0,
        is_active boolean not null default true,
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now(),
        tenant_id uuid not null default gen_random_uuid()
      );
    `);
    if (prefixed) {
      await db.exec(`
        create view public.items with (security_invoker = on) as
        select id, sku, name, item_type, category, base_unit, purchase_unit, purchase_unit_qty,
               default_min_stock_level, is_active, created_at, updated_at, tenant_id
        from public.inv_items;
      `);
    }

    await db.exec(m0058);
    await db.exec(m0058); // Idempotent re-apply.

    await db.query(
      `insert into public.items(sku, name, item_type, category, base_unit, purchase_unit, image_url, item_condition)
       values ('EQP-099', 'โต๊ะทำงานมือสอง', 'inventory', 'ครุภัณฑ์/เครื่องใช้ไฟฟ้า', 'ตัว', 'ตัว', 'https://example.supabase.co/storage/v1/object/public/shop-assets/t/item.webp', 'used')`
    );
    const { rows } = await db.query(`select sku, image_url, item_condition from public.items where sku = 'EQP-099'`);
    assert.equal(rows[0].item_condition, 'used');
    assert.ok(rows[0].image_url.endsWith('.webp'));

    await assert.rejects(
      db.query(
        `insert into public.items(sku, name, item_type, category, base_unit, purchase_unit, item_condition)
         values ('EQP-100', 'bad', 'inventory', 'ทั่วไป', 'ชิ้น', 'ชิ้น', 'broken')`
      )
    );

    console.log(`0058 ${prefixed ? 'inv_items + view' : 'legacy items'}: image_url, item_condition check, view refresh PASS`);
  } finally {
    await db.close();
  }
}
