import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const m0057 = fs.readFileSync('supabase/migrations/0057_user_module_permissions.sql', 'utf8');
const uid1 = '00000000-0000-0000-0000-000000000001';
const uid2 = '00000000-0000-0000-0000-000000000002';
const superUid = '00000000-0000-0000-0000-000000000003';

const db = new PGlite();
try {
  await db.exec(`
    create role anon; create role authenticated;
    create schema rrs_private;
    create function rrs_private.actor_uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid',true),'')::uuid $$;
    create table public.profiles(id uuid primary key, role text);
    insert into public.profiles values ('${uid1}','admin'),('${uid2}','staff'),('${superUid}','super_admin');
    create function public.inv_fn_current_role() returns text language sql stable security definer as $$ select role from public.profiles where id = rrs_private.actor_uid() $$;
    grant usage on schema rrs_private to authenticated;
    grant execute on function rrs_private.actor_uid() to authenticated;
    grant execute on function public.inv_fn_current_role() to authenticated;
  `);

  await db.exec(m0057);
  await db.exec(m0057); // Idempotent re-apply.

  // Owner inserts permissions
  await db.query(
    `insert into public.user_module_permissions(user_id, module_key, can_view, can_write, granted_by)
     values ($1, 'audit', false, false, $3), ($2, 'history', false, false, $3)`,
    [uid1, uid2, superUid]
  );

  // Reject invalid module key
  await assert.rejects(
    db.query(`insert into public.user_module_permissions(user_id, module_key, can_view, can_write) values ($1, 'bogus', true, false)`, [uid1])
  );

  // Reject write without view
  await assert.rejects(
    db.query(`insert into public.user_module_permissions(user_id, module_key, can_view, can_write) values ($1, 'expenses', false, true)`, [uid1])
  );

  // Authenticated user 1 sees only own rows and cannot write
  await db.query(`select set_config('test.uid', $1, false)`, [uid1]);
  await db.exec('set role authenticated');
  const own = await db.query(`select user_id, module_key, can_view from public.user_module_permissions`);
  assert.equal(own.rows.length, 1);
  assert.equal(own.rows[0].user_id, uid1);
  assert.equal(own.rows[0].module_key, 'audit');
  assert.equal(own.rows[0].can_view, false);
  await assert.rejects(
    db.query(`insert into public.user_module_permissions(user_id, module_key, can_view, can_write) values ($1, 'pos', true, true)`, [uid1]),
    /permission denied/
  );
  await assert.rejects(
    db.query(`update public.user_module_permissions set can_view = true where user_id = $1`, [uid1]),
    /permission denied/
  );
  await assert.rejects(
    db.query(`delete from public.user_module_permissions where user_id = $1`, [uid1]),
    /permission denied/
  );

  // Super Admin can SELECT all rows via RLS
  await db.exec('reset role');
  await db.query(`select set_config('test.uid', $1, false)`, [superUid]);
  await db.exec('set role authenticated');
  const all = await db.query(`select user_id, module_key from public.user_module_permissions`);
  assert.equal(all.rows.length, 2);

  // Anon cannot even SELECT
  await db.exec('reset role; set role anon');
  await assert.rejects(db.query(`select * from public.user_module_permissions`), /permission denied/);

  console.log('0057 user_module_permissions: schema, check constraints, RLS isolation, write lockdown PASS');
} finally {
  await db.close();
}
