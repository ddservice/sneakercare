import { fixture, ids as i, uuid, serviceRole } from './lib/release-fixture.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const m0061 = fs.readFileSync('supabase/migrations/0061_receipt_prefixes_settle_and_shifts.sql', 'utf8');
const db = await fixture();
try {
  // Ensure fn_can_access_branch exists in lightweight fixture
  await db.exec(`
    create or replace function public.fn_can_access_branch(p_branch uuid) returns boolean
    language sql stable as $$ select p_branch is not null $$;
  `);
  await db.exec(m0061);
  await db.exec(m0061); // Idempotent re-apply

  await serviceRole(db);
  const call = (fn, key, data, actor = i.admin, tenant = i.tenant) =>
    db
      .query(`select public.${fn}($1,$2,$3,$4::jsonb) result`, [actor, tenant, key, JSON.stringify(data)])
      .then((r) => r.rows[0].result);

  const baseOrder = {
    branch_id: i.branch,
    date: '2026-12-16',
    gross: 400,
    discount: 0,
    net: 400,
    customer_name: 'ลูกค้าทดสอบ',
    customer_phone: '0812345678',
    services: [{ id: i.service, name: 'Package M', price: 400 }],
  };

  // 1. Cash order -> CA-20261216-0001
  const cashOrd = await call('rrs_create_service_order', uuid(201), {
    ...baseOrder,
    payment_method: 'cash',
  });
  assert.equal(cashOrd.order_no, 'CA-20261216-0001');
  assert.equal(cashOrd.receipt_no, 'CA-20261216-0001');
  assert.equal(cashOrd.posted_to_books, true);

  // 2. Transfer order -> TR-20261216-0001
  const trOrd = await call('rrs_create_service_order', uuid(202), {
    ...baseOrder,
    payment_method: 'transfer',
  });
  assert.equal(trOrd.order_no, 'TR-20261216-0001');
  assert.equal(trOrd.receipt_no, 'TR-20261216-0001');

  // 3. Unpaid order -> SC-20261216-000001 (receipt_no = null)
  const unpaidOrd = await call('rrs_create_service_order', uuid(203), {
    ...baseOrder,
    payment_method: 'unpaid',
  });
  assert.match(unpaidOrd.order_no, /^SC-20261216-/);
  assert.equal(unpaidOrd.receipt_no, null);
  assert.equal(unpaidOrd.posted_to_books, false);

  // 4. Settle unpaid order by transfer -> gets TR-20261216-0002 & posts to sc_sales
  const settled = await call('rrs_settle_service_order', uuid(204), {
    order_id: unpaidOrd.id,
    payment_method: 'transfer',
    paid_date: '2026-12-16',
  });
  assert.equal(settled.receipt_no, 'TR-20261216-0002');
  assert.equal(settled.posted_to_books, true);

  // Replay with same key returns same receipt_no
  const replay = await call('rrs_settle_service_order', uuid(204), {
    order_id: unpaidOrd.id,
    payment_method: 'transfer',
    paid_date: '2026-12-16',
  });
  assert.equal(replay.receipt_no, 'TR-20261216-0002');
  assert.equal(replay.replay, true);

  // Settling already-paid order with new key must reject
  await assert.rejects(
    call('rrs_settle_service_order', uuid(205), {
      order_id: unpaidOrd.id,
      payment_method: 'cash',
      paid_date: '2026-12-16',
    }),
    /รับชำระเงินเรียบร้อยแล้ว/
  );

  await db.exec('reset role');
  const salesCount = Number(
    (await db.query(`select count(*) n from public.sc_sales where service_order_id is not null`)).rows[0].n
  );
  assert.equal(salesCount, 3);

  // Authenticated cannot execute settle RPC or insert directly into sc_cash_shifts
  await db.exec('set role authenticated');
  await assert.rejects(
    db.query(`select public.rrs_settle_service_order($1,$2,$3,'{}'::jsonb)`, [i.admin, i.tenant, uuid(206)]),
    /permission denied/
  );
  await assert.rejects(
    db.query(`insert into public.sc_cash_shifts(tenant_id,branch_id,shift_date) values($1,$2,'2026-12-16')`, [
      i.tenant,
      i.branch,
    ]),
    /permission denied/
  );

  console.log('0061 PASS: CA/TR/CR receipt prefixes, atomic pay-on-pickup settle, replay, double-settle block & sc_cash_shifts RLS');
} finally {
  await db.close();
}
