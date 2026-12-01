import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const server = readFileSync('server.ts', 'utf8');
const migration = readFileSync('migrations/manohub-new-project/99_staff_invite_and_step_up_boundaries.sql', 'utf8');

// Behaviour is verified against PostgreSQL by scripts/verify-staff-boundary-migration.mjs.
describe('platform staff invitation boundary', () => {
  it('never writes staff records with the service-role key', () => {
    expect(server).not.toMatch(/supabaseServiceClient\.from\('platform_staff_members'\)/);
    expect(server).toContain("client.rpc('admin_grant_platform_staff'");
  });

  it('requires step-up and refuses to overwrite existing staff records', () => {
    expect(migration).toContain("coalesce((select auth.jwt()->>'aal'), 'aal1') <> 'aal2'");
    expect(migration).toContain('already has a staff record');
  });

  it('removes direct execution of sensitive command targets', () => {
    expect(migration).toContain("revoke execute on function %s from public, anon, authenticated");
    for (const fn of ['admin_purge_subscriber', 'record_commercial_payment', 'admin_update_platform_staff']) {
      expect(migration).toContain(`'${fn}'`);
    }
  });
});
