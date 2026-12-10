import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../lib/supabaseClient', () => ({ supabase: {} }));
import {
  formatMerchandisePrice,
  normalizeWhatsappNumber,
  slugifyProductName,
  whatsappEnquiryUrl,
} from '../../lib/merchandiseApi';
import { buildWorkspaceNavigation } from '../../config/workspaceNavigation';

const read = (path: string) => readFileSync(path, 'utf8');
const migration = read('supabase/migrations/20261210000200_merchandise_storefront.sql');

describe('merchandise storefront', () => {
  it('keeps the mirrored migration byte-identical', () => {
    expect(read('migrations/manohub-new-project/103_merchandise_storefront.sql')).toBe(migration);
  });

  it('lets anyone read only published products and only platform admins write', () => {
    expect(migration).toContain('enable row level security');
    expect(migration).toContain('grant select on public.merchandise_products to anon, authenticated');
    expect(migration).not.toMatch(/grant (insert|update|delete|all)[^;]*to anon/);
    expect(migration).toMatch(/for select to anon, authenticated\s+using \(status = 'published' or \(select public\.is_platform_admin\(\)\)\)/);
    for (const action of ['insert', 'update', 'delete']) {
      expect(migration).toMatch(new RegExp(`merchandise_products_admin_${action}[\\s\\S]*?is_platform_admin`));
    }
  });

  it('has no checkout, cart or order tables', () => {
    expect(migration.match(/create table if not exists public\.(\w+)/g)).toEqual(['create table if not exists public.merchandise_products']);
  });

  it('builds clean product links', () => {
    expect(slugifyProductName('  iDerra T-Shirt (Black) ')).toBe('iderra-t-shirt-black');
    expect(slugifyProductName('Café Mug')).toBe('cafe-mug');
    expect(slugifyProductName('***')).toBe('');
  });

  it('formats prices and shows price on request when empty', () => {
    expect(formatMerchandisePrice(null, 'SLE')).toBe('Price on request');
    expect(formatMerchandisePrice(250, 'SLE')).toMatch(/250/);
  });

  it('validates WhatsApp numbers and builds an enquiry link', () => {
    expect(normalizeWhatsappNumber('+232 76 123-456')).toBe('+23276123456');
    expect(normalizeWhatsappNumber('  ')).toBeNull();
    expect(() => normalizeWhatsappNumber('call me')).toThrow();
    const url = whatsappEnquiryUrl({ name: 'Cap', slug: 'cap', contactWhatsapp: '+23276123456' }, 'https://example.com');
    expect(url).toMatch(/^https:\/\/wa\.me\/23276123456\?text=/);
    expect(decodeURIComponent(url!.split('text=')[1])).toContain('https://example.com/shop/cap');
    expect(whatsappEnquiryUrl({ name: 'Cap', slug: 'cap', contactWhatsapp: null }, 'https://example.com')).toBeNull();
  });

  it('shows the Merchandise Store only to platform admins', () => {
    const ids = (groups: ReturnType<typeof buildWorkspaceNavigation>) => groups.flatMap((group) => group.items.map((item) => item.id));
    const base = { cmsRole: null, features: new Set<string>(), organizationType: 'Business', subscriberType: 'free' } as const;
    expect(ids(buildWorkspaceNavigation({ ...base, isPlatformAdmin: true } as never))).toContain('merchandise');
    expect(ids(buildWorkspaceNavigation({ ...base, isPlatformAdmin: false, platformStaffRole: 'editorial' } as never))).not.toContain('merchandise');
    expect(ids(buildWorkspaceNavigation({ ...base, isPlatformAdmin: false } as never))).not.toContain('merchandise');
  });

  it('routes the public shop and links it from the landing page', () => {
    expect(read('src/App.tsx')).toContain('<Route path="/shop" element={<ShopPage />} />');
    expect(read('src/App.tsx')).toContain('<Route path="/shop/:slug" element={<ShopProductPage />} />');
    expect(read('src/components/LandingPage.tsx')).toContain('<a href="/shop">Shop</a>');
    expect(read('src/components/WorkspaceRouteResolver.tsx')).toMatch(/activeTab === 'merchandise'[\s\S]*?if \(!isPlatformAdmin\) return adminDenied\(\)/);
  });
});
