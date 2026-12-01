import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const migration = readFileSync('migrations/manohub-new-project/100_advert_tracking_and_payment_step_up.sql', 'utf8');
const supabaseCopy = readFileSync('supabase/migrations/20261201000200_advert_tracking_and_payment_step_up.sql', 'utf8');

function definition(name: string): string {
  const start = migration.indexOf(`CREATE OR REPLACE FUNCTION public.${name}(`);
  expect(start).toBeGreaterThanOrEqual(0);
  const end = migration.indexOf('$function$;', start);
  return migration.slice(start, end);
}

describe('advert tracking and payment approval repair (migration 100)', () => {
  it('ships the same migration in both trees', () => {
    expect(supabaseCopy).toBe(migration);
  });

  it('runs the public tracking wrapper as its owner so the revoked prune helper still runs', () => {
    const tracking = definition('track_advert_event');
    expect(tracking).toContain('SECURITY DEFINER');
    expect(tracking).toContain("SET search_path TO 'pg_catalog'");
    expect(tracking).toContain('private.track_advert_event_internal(');
    expect(tracking).toContain('perform private.maybe_prune_public_measurements()');
    // Visitors must still be unable to call the private helper directly.
    expect(migration).not.toMatch(/grant execute on function private\./i);
  });

  it('requires a multi-factor session to approve subscription and advert payments', () => {
    for (const name of ['review_subscription_payment', 'confirm_advert_order']) {
      const body = definition(name);
      expect(body).toContain("raise exception 'Platform administrator access is required'");
      expect(body).toContain("coalesce((select auth.jwt()->>'aal'), 'aal1') <> 'aal2'");
    }
  });
});
