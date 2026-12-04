import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(path, 'utf8');

describe('iDerra brand', () => {
  it('uses iDerra in customer-facing entry points', () => {
    expect(read('index.html')).toContain('<title>iDerra</title>');
    expect(read('index.html')).toContain('href="/iderra-favicon.svg?v=3"');
    expect(read('public/site.webmanifest')).toContain('"name": "iDerra"');
    for (const asset of ['iderra-horizontal.svg', 'iderra-horizontal-light.svg', 'iderra-favicon.svg', 'iderra-mono.svg', 'iderra-mark.svg']) {
      expect(read(`public/${asset}`)).toContain('aria-label="iDerra"');
    }
    expect(read('src/App.tsx')).toContain('src="/iderra-horizontal.svg?v=3"');
    expect(read('server/email/templates.ts')).toContain('<span style="color:#10b981">i</span>Derra');
    expect(read('server.ts')).toContain('content="iDerra"');
  });

  it('leaves no previous brand names in customer-facing code', () => {
    for (const file of ['index.html', 'src/App.tsx', 'src/components/LandingPage.tsx', 'src/components/AuthScreens.tsx', 'server/email/templates.ts', 'server.ts']) {
      expect(read(file)).not.toMatch(/Hyderra|HYDERRA|hyderra-|MANO<span/);
    }
  });

  it('preserves infrastructure identifiers needed by the live deployment', () => {
    expect(read('wrangler.containers.toml')).toContain('MANOHUB_CONTAINER');
    expect(read('worker/index.ts')).toContain('ManohubContainer');
    expect(read('server.ts')).toContain('MANOHUB_ENVIRONMENT');
  });

  it('keeps mirrored forward-only migrations byte-identical', () => {
    expect(read('supabase/migrations/20260815210000_hyderra_brand_transition.sql'))
      .toBe(read('migrations/manohub-new-project/86_hyderra_brand_transition.sql'));
    expect(read('supabase/migrations/20261204000100_iderra_brand_rename.sql'))
      .toBe(read('migrations/manohub-new-project/101_iderra_brand_rename.sql'));
  });
});
