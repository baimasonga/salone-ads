// Isolated PostgreSQL regression for migration 99; never executes against the
// live database. Usage:
//   PGLITE_MODULE_PATH=/path/to/@electric-sql/pglite/dist/index.js \
//     node scripts/verify-staff-boundary-migration.mjs
import { pathToFileURL } from 'node:url';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const modulePath = process.env.PGLITE_MODULE_PATH;
if (!modulePath) throw new Error('Set PGLITE_MODULE_PATH to an installed @electric-sql/pglite/dist/index.js');
const { PGlite } = await import(pathToFileURL(modulePath).href);

const OWNER = '00000000-0000-0000-0000-000000000001';
const ADMIN = '00000000-0000-0000-0000-000000000002';
const REVOKED = '00000000-0000-0000-0000-000000000003';
const OUTSIDER = '00000000-0000-0000-0000-000000000004';
const INVITEE = '00000000-0000-0000-0000-000000000005';

const db = new PGlite();
const as = async (user, aal) => {
  await db.exec(`reset role;
    select set_config('test.user','${user}',false);
    select set_config('test.aal','${aal}',false);
    set role authenticated;`);
};

try {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth; create schema private;
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.user',true),'')::uuid$$;
    create function auth.jwt() returns jsonb language sql stable as $$select jsonb_build_object('aal',nullif(current_setting('test.aal',true),''))$$;
    grant usage on schema auth, private, public to anon, authenticated, service_role;
    grant execute on all functions in schema auth to anon, authenticated, service_role;
    create table auth.users(id uuid primary key, email text);
    create table public.platform_staff_members(
      user_id uuid primary key, email text not null, role text not null, status text not null,
      invited_by uuid, invited_at timestamptz, accepted_at timestamptz, suspended_at timestamptz,
      suspension_reason text, updated_at timestamptz default now());
    create table public.audit_logs(actor_id uuid, action text, entity_type text, entity_id text, metadata jsonb);
    create function public.is_platform_admin() returns boolean language sql stable security definer set search_path='' as $$
      select exists(select 1 from public.platform_staff_members s where s.user_id=(select auth.uid())
        and s.status in ('invited','active') and s.role in ('owner','administrator'))$$;
    grant execute on function public.is_platform_admin() to authenticated;

    -- Stand-ins for two of the sensitive command targets.
    create function public.admin_purge_subscriber(p_org_id uuid, p_confirmation text, p_reason text)
      returns void language plpgsql security definer set search_path='' as $$begin end$$;
    create function public.record_commercial_payment(p_invoice_id uuid, p_reference text, p_method text, p_amount numeric)
      returns void language plpgsql security definer set search_path='' as $$begin end$$;
    grant execute on function public.admin_purge_subscriber(uuid,text,text) to authenticated;
    grant execute on function public.record_commercial_payment(uuid,text,text,numeric) to authenticated;
    create function public.execute_wrapper() returns void language plpgsql security definer set search_path='' as $$
      begin perform public.admin_purge_subscriber(null, 'x', 'y'); end$$;
    grant execute on function public.execute_wrapper() to authenticated;

    insert into auth.users values
      ('${OWNER}','owner@example.com'), ('${ADMIN}','admin@example.com'),
      ('${REVOKED}','revoked@example.com'), ('${OUTSIDER}','person@example.com'),
      ('${INVITEE}','new@example.com');
    insert into public.platform_staff_members(user_id,email,role,status) values
      ('${OWNER}','owner@example.com','owner','active'),
      ('${ADMIN}','admin@example.com','administrator','active'),
      ('${REVOKED}','revoked@example.com','administrator','revoked');
  `);

  await db.exec(fs.readFileSync('migrations/manohub-new-project/99_staff_invite_and_step_up_boundaries.sql', 'utf8'));
  assert.equal(
    fs.readFileSync('migrations/manohub-new-project/99_staff_invite_and_step_up_boundaries.sql', 'utf8'),
    fs.readFileSync('supabase/migrations/20261201000100_staff_invite_and_step_up_boundaries.sql', 'utf8'),
    'Both migration trees must carry the same migration 99',
  );

  const grant = (email, role, invited = null) =>
    db.query('select public.admin_grant_platform_staff($1,$2,$3) as r', [email, role, invited]);

  // Step-up is required.
  await as(ADMIN, 'aal1');
  await assert.rejects(grant('person@example.com', 'support'), /Additional verification/);

  // Non-admins are refused.
  await as(OUTSIDER, 'aal2');
  await assert.rejects(grant('new@example.com', 'administrator'), /administrator access is required/);

  await as(ADMIN, 'aal2');
  // The owner cannot be demoted through an invitation.
  await assert.rejects(grant('OWNER@example.com', 'support'), /already has a staff record \(active\)/);
  // Revoked staff cannot be reinstated through an invitation.
  await assert.rejects(grant('revoked@example.com', 'administrator'), /already has a staff record \(revoked\)/);
  // The owner role cannot be granted.
  await assert.rejects(grant('person@example.com', 'owner'), /valid staff role/);
  // Unknown email: nothing is written; the server must send an invitation.
  assert.deepEqual((await grant('unknown@example.com', 'support')).rows[0].r, { needsInvitation: true });
  // A mismatched invited account id is refused.
  await assert.rejects(grant('person@example.com', 'support', INVITEE), /does not match/);
  // Existing account without a staff record is granted directly.
  assert.equal((await grant('person@example.com', 'finance')).rows[0].r.status, 'active');
  // A freshly invited account is recorded as invited.
  assert.equal((await grant('new@example.com', 'auditor', INVITEE)).rows[0].r.status, 'invited');

  await db.exec('reset role');
  const staff = (await db.query('select user_id, role, status from public.platform_staff_members order by user_id')).rows;
  assert.deepEqual(staff.map(r => [r.role, r.status]), [
    ['owner', 'active'], ['administrator', 'active'], ['administrator', 'revoked'], ['finance', 'active'], ['auditor', 'invited'],
  ]);
  assert.equal((await db.query('select count(*)::int as n from public.audit_logs')).rows[0].n, 2);

  // Sensitive functions are no longer directly callable, even at aal2 ...
  await as(ADMIN, 'aal2');
  await assert.rejects(db.query("select public.admin_purge_subscriber(null,'x','y')"), /permission denied/);
  await assert.rejects(db.query("select public.record_commercial_payment(null,'x','y',1)"), /permission denied/);
  // ... but a SECURITY DEFINER wrapper (execute_backend_command) still can.
  await db.query('select public.execute_wrapper()');

  console.log('Migration 99 staff and step-up boundaries verified.');
} finally {
  await db.close();
}
