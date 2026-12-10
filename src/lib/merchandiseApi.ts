import { supabase } from './supabaseClient';
import { uploadScannedFile } from './fileSecurity';

// iDerra merchandise storefront. Display only: products are showcased so
// people know iDerra sells them, with an optional WhatsApp enquiry link.
// There is no cart, checkout or order record.

export type MerchandiseStatus = 'draft' | 'published' | 'archived';

export interface MerchandiseProduct {
  id: string;
  slug: string;
  name: string;
  description: string;
  category: string;
  price: number | null;
  currencyCode: string;
  imageUrls: string[];
  inStock: boolean;
  featured: boolean;
  sortOrder: number;
  contactWhatsapp: string | null;
  status: MerchandiseStatus;
  publishedAt: string | null;
  updatedAt: string;
}

export type MerchandiseDraft = Omit<MerchandiseProduct, 'id' | 'publishedAt' | 'updatedAt'> & { id?: string };

const SELECT = 'id, slug, name, description, category, price, currency_code, image_urls, in_stock, featured, sort_order, contact_whatsapp, status, published_at, updated_at';
export const MAX_MERCHANDISE_IMAGES = 6;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

type Row = {
  id: string; slug: string; name: string; description: string | null; category: string | null;
  price: number | string | null; currency_code: string; image_urls: string[] | null; in_stock: boolean;
  featured: boolean; sort_order: number; contact_whatsapp: string | null; status: MerchandiseStatus;
  published_at: string | null; updated_at: string;
};

function mapProduct(row: Row): MerchandiseProduct {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description ?? '',
    category: row.category ?? '',
    price: row.price === null || row.price === undefined ? null : Number(row.price),
    currencyCode: row.currency_code,
    imageUrls: row.image_urls ?? [],
    inStock: row.in_stock,
    featured: row.featured,
    sortOrder: row.sort_order,
    contactWhatsapp: row.contact_whatsapp,
    status: row.status,
    publishedAt: row.published_at,
    updatedAt: row.updated_at,
  };
}

export function slugifyProductName(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120)
    .replace(/-+$/g, '');
}

export function formatMerchandisePrice(price: number | null, currencyCode: string): string {
  if (price === null) return 'Price on request';
  try {
    return new Intl.NumberFormat('en-SL', { style: 'currency', currency: currencyCode, maximumFractionDigits: 2 }).format(price);
  } catch {
    return `${currencyCode} ${price.toLocaleString()}`;
  }
}

export function normalizeWhatsappNumber(value: string): string | null {
  const trimmed = value.replace(/[\s()-]/g, '');
  if (!trimmed) return null;
  if (!/^\+?[0-9]{8,15}$/.test(trimmed)) throw new Error('Enter the WhatsApp number with country code, for example +23276123456.');
  return trimmed;
}

export function whatsappEnquiryUrl(product: Pick<MerchandiseProduct, 'name' | 'slug' | 'contactWhatsapp'>, origin: string): string | null {
  if (!product.contactWhatsapp) return null;
  const digits = product.contactWhatsapp.replace(/^\+/, '');
  const text = `Hello iDerra, I'm interested in "${product.name}". ${origin}/shop/${product.slug}`;
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

// Public: published products, featured first (anon-readable via RLS).
export async function fetchPublishedMerchandise(limit = 120): Promise<MerchandiseProduct[]> {
  const { data, error } = await supabase
    .from('merchandise_products')
    .select(SELECT)
    .eq('status', 'published')
    .order('featured', { ascending: false })
    .order('sort_order', { ascending: true })
    .order('published_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return ((data ?? []) as Row[]).map(mapProduct);
}

// Public: one published product by slug.
export async function fetchMerchandiseBySlug(slug: string): Promise<MerchandiseProduct | null> {
  const { data, error } = await supabase
    .from('merchandise_products')
    .select(SELECT)
    .eq('slug', slug)
    .eq('status', 'published')
    .maybeSingle();
  if (error) throw error;
  return data ? mapProduct(data as Row) : null;
}

// Admin: every product in any status (RLS limits this to platform admins).
export async function fetchAllMerchandise(): Promise<MerchandiseProduct[]> {
  const { data, error } = await supabase
    .from('merchandise_products')
    .select(SELECT)
    .order('sort_order', { ascending: true })
    .order('updated_at', { ascending: false });
  if (error) throw error;
  return ((data ?? []) as Row[]).map(mapProduct);
}

export async function saveMerchandiseProduct(draft: MerchandiseDraft): Promise<MerchandiseProduct> {
  const name = draft.name.trim();
  if (name.length < 2) throw new Error('Give the product a name.');
  const slug = slugifyProductName(draft.slug || name);
  if (!slug) throw new Error('The product link needs at least one letter or number.');
  if (draft.price !== null && (!Number.isFinite(draft.price) || draft.price < 0)) throw new Error('Price must be zero or more.');
  if (draft.imageUrls.length > MAX_MERCHANDISE_IMAGES) throw new Error(`Use at most ${MAX_MERCHANDISE_IMAGES} images.`);
  const payload = {
    slug,
    name,
    description: draft.description.trim(),
    category: draft.category.trim(),
    price: draft.price,
    currency_code: draft.currencyCode.trim().toUpperCase() || 'SLE',
    image_urls: draft.imageUrls,
    in_stock: draft.inStock,
    featured: draft.featured,
    sort_order: Math.trunc(draft.sortOrder) || 0,
    contact_whatsapp: draft.contactWhatsapp ? normalizeWhatsappNumber(draft.contactWhatsapp) : null,
    status: draft.status,
  };
  const query = draft.id
    ? supabase.from('merchandise_products').update(payload).eq('id', draft.id)
    : supabase.from('merchandise_products').insert(payload);
  const { data, error } = await query.select(SELECT).single();
  if (error) {
    if (error.code === '23505') throw new Error('Another product already uses this link. Change the product link.');
    throw error;
  }
  return mapProduct(data as Row);
}

export async function deleteMerchandiseProduct(id: string): Promise<void> {
  const { error } = await supabase.from('merchandise_products').delete().eq('id', id);
  if (error) throw error;
}

export async function uploadMerchandiseImage(file: File): Promise<string> {
  if (!IMAGE_TYPES.has(file.type)) throw new Error('Choose a JPG, PNG, WebP or GIF image.');
  if (file.size > MAX_IMAGE_BYTES) throw new Error('Keep product images under 10MB.');
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Please sign in.');
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const path = `${user.id}/merchandise/${Date.now()}-${safeName}`;
  const uploadedPath = await uploadScannedFile(file, 'image', 'landing-cms-media', path);
  return supabase.storage.from('landing-cms-media').getPublicUrl(uploadedPath).data.publicUrl;
}
