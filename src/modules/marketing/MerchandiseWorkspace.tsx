import { useCallback, useEffect, useState } from 'react';
import { ExternalLink, ImagePlus, Loader2, Pencil, Plus, Save, Trash2, X } from 'lucide-react';
import {
  deleteMerchandiseProduct,
  fetchAllMerchandise,
  formatMerchandisePrice,
  MAX_MERCHANDISE_IMAGES,
  type MerchandiseDraft,
  type MerchandiseProduct,
  type MerchandiseStatus,
  saveMerchandiseProduct,
  slugifyProductName,
  uploadMerchandiseImage,
} from '../../lib/merchandiseApi';

const EMPTY_DRAFT: MerchandiseDraft = {
  slug: '', name: '', description: '', category: '', price: null, currencyCode: 'SLE', imageUrls: [],
  inStock: true, featured: false, sortOrder: 0, contactWhatsapp: '', status: 'draft',
};

const STATUS_LABELS: Record<MerchandiseStatus, string> = { draft: 'Draft', published: 'Published', archived: 'Archived' };
const inputClass = 'mt-1 block w-full border border-slate-300 p-2.5 text-sm font-normal normal-case text-slate-900';
const labelClass = 'block text-xs font-bold uppercase text-slate-600';

function toDraft(product: MerchandiseProduct): MerchandiseDraft {
  return { ...product, contactWhatsapp: product.contactWhatsapp ?? '' };
}

// Platform admin workspace for the public iDerra merchandise showcase (/shop).
export function MerchandiseWorkspace() {
  const [products, setProducts] = useState<MerchandiseProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState<MerchandiseDraft | null>(null);
  const [slugTouched, setSlugTouched] = useState(false);
  const [priceText, setPriceText] = useState('');
  const [busy, setBusy] = useState('');
  const [feedback, setFeedback] = useState('');

  const load = useCallback(async () => {
    setProducts(await fetchAllMerchandise());
  }, []);

  useEffect(() => {
    load().catch((error) => setFeedback(error instanceof Error ? error.message : 'Products could not be loaded.'))
      .finally(() => setLoading(false));
  }, [load]);

  const openEditor = (product?: MerchandiseProduct) => {
    const next = product ? toDraft(product) : { ...EMPTY_DRAFT };
    setDraft(next);
    setSlugTouched(Boolean(product));
    setPriceText(next.price === null ? '' : String(next.price));
    setFeedback('');
  };

  const update = <K extends keyof MerchandiseDraft>(key: K, value: MerchandiseDraft[K]) =>
    setDraft((current) => (current ? { ...current, [key]: value } : current));

  const onNameChange = (name: string) => {
    setDraft((current) => (current ? { ...current, name, slug: slugTouched ? current.slug : slugifyProductName(name) } : current));
  };

  const onUpload = async (files: FileList | null) => {
    if (!draft || !files?.length) return;
    const room = MAX_MERCHANDISE_IMAGES - draft.imageUrls.length;
    if (room <= 0) { setFeedback(`A product can have at most ${MAX_MERCHANDISE_IMAGES} images.`); return; }
    setBusy('upload');
    setFeedback('');
    try {
      const uploaded: string[] = [];
      for (const file of Array.from(files).slice(0, room)) uploaded.push(await uploadMerchandiseImage(file));
      setDraft((current) => (current ? { ...current, imageUrls: [...current.imageUrls, ...uploaded] } : current));
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : 'The image could not be uploaded.');
    } finally {
      setBusy('');
    }
  };

  const onSave = async () => {
    if (!draft) return;
    const price = priceText.trim() === '' ? null : Number(priceText.replace(/,/g, ''));
    if (price !== null && !Number.isFinite(price)) { setFeedback('Enter the price as a number, or leave it empty for "Price on request".'); return; }
    setBusy('save');
    setFeedback('');
    try {
      const saved = await saveMerchandiseProduct({ ...draft, price });
      await load();
      setDraft(null);
      setFeedback(`Saved "${saved.name}".`);
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : 'The product could not be saved.');
    } finally {
      setBusy('');
    }
  };

  const onDelete = async (product: MerchandiseProduct) => {
    if (!window.confirm(`Delete "${product.name}" permanently? To hide it instead, set it to Archived.`)) return;
    setBusy(product.id);
    try {
      await deleteMerchandiseProduct(product.id);
      await load();
      setFeedback(`Deleted "${product.name}".`);
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : 'The product could not be deleted.');
    } finally {
      setBusy('');
    }
  };

  return (
    <div className="space-y-6">
      <div className="border-2 border-slate-950 bg-white p-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-slate-950">Merchandise Store</h1>
          <p className="text-sm text-slate-600 mt-1 max-w-2xl">Products shown on the public iDerra shop. Only published products are visible to visitors. There is no checkout; visitors can ask about a product on WhatsApp.</p>
        </div>
        <div className="flex gap-2">
          <a href="/shop" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 border-2 border-slate-950 bg-white px-4 py-2 text-sm font-bold">
            <ExternalLink className="h-4 w-4" aria-hidden="true" /> View shop
          </a>
          <button type="button" onClick={() => openEditor()} className="inline-flex items-center gap-2 border-2 border-slate-950 bg-slate-950 px-4 py-2 text-sm font-bold text-white cursor-pointer">
            <Plus className="h-4 w-4" aria-hidden="true" /> Add product
          </button>
        </div>
      </div>

      {feedback && <p role="status" className="border-2 border-slate-950 bg-amber-50 p-3 text-sm text-slate-800">{feedback}</p>}

      {draft && (
        <section aria-label={draft.id ? 'Edit product' : 'New product'} className="border-2 border-slate-950 bg-white p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold">{draft.id ? 'Edit product' : 'New product'}</h2>
            <button type="button" onClick={() => setDraft(null)} aria-label="Close editor" className="cursor-pointer p-1"><X className="h-5 w-5" aria-hidden="true" /></button>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <label className={labelClass}>Name<input value={draft.name} onChange={(e) => onNameChange(e.target.value)} maxLength={160} className={inputClass} /></label>
            <label className={labelClass}>Product link<input value={draft.slug} onChange={(e) => { setSlugTouched(true); update('slug', e.target.value); }} onBlur={() => update('slug', slugifyProductName(draft.slug))} maxLength={120} className={inputClass} />
              <span className="mt-1 block text-[11px] font-normal normal-case text-slate-500">/shop/{draft.slug || 'product-name'}</span>
            </label>
            <label className={labelClass}>Category<input value={draft.category} onChange={(e) => update('category', e.target.value)} maxLength={80} placeholder="e.g. Apparel" className={inputClass} /></label>
            <div className="grid grid-cols-[1fr_6rem] gap-2">
              <label className={labelClass}>Price<input value={priceText} onChange={(e) => setPriceText(e.target.value)} inputMode="decimal" placeholder="Empty = price on request" className={inputClass} /></label>
              <label className={labelClass}>Currency<input value={draft.currencyCode} onChange={(e) => update('currencyCode', e.target.value.toUpperCase().slice(0, 3))} className={inputClass} /></label>
            </div>
            <label className={`${labelClass} md:col-span-2`}>Description<textarea value={draft.description} onChange={(e) => update('description', e.target.value)} maxLength={5000} rows={5} className={inputClass} /></label>
            <label className={labelClass}>WhatsApp number for enquiries<input value={draft.contactWhatsapp ?? ''} onChange={(e) => update('contactWhatsapp', e.target.value)} placeholder="+23276123456" className={inputClass} /></label>
            <label className={labelClass}>Status<select value={draft.status} onChange={(e) => update('status', e.target.value as MerchandiseStatus)} className={inputClass}>
              {(Object.keys(STATUS_LABELS) as MerchandiseStatus[]).map((status) => <option key={status} value={status}>{STATUS_LABELS[status]}</option>)}
            </select></label>
            <label className={labelClass}>Display order<input type="number" value={draft.sortOrder} onChange={(e) => update('sortOrder', Number(e.target.value) || 0)} className={inputClass} />
              <span className="mt-1 block text-[11px] font-normal normal-case text-slate-500">Lower numbers appear first.</span>
            </label>
            <div className="flex flex-col justify-center gap-2 text-sm">
              <label className="flex items-center gap-2"><input type="checkbox" checked={draft.inStock} onChange={(e) => update('inStock', e.target.checked)} /> In stock</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={draft.featured} onChange={(e) => update('featured', e.target.checked)} /> Featured (shown first)</label>
            </div>
          </div>

          <div>
            <p className={labelClass}>Images ({draft.imageUrls.length}/{MAX_MERCHANDISE_IMAGES}) — the first image is the main one</p>
            <div className="mt-2 flex flex-wrap gap-3">
              {draft.imageUrls.map((url, index) => (
                <div key={url} className="relative h-24 w-24 border border-slate-300">
                  <img src={url} alt={`Product image ${index + 1}`} className="h-full w-full object-cover" />
                  <button type="button" aria-label={`Remove image ${index + 1}`} onClick={() => update('imageUrls', draft.imageUrls.filter((item) => item !== url))} className="absolute -top-2 -right-2 bg-white border border-slate-950 p-0.5 cursor-pointer"><X className="h-3.5 w-3.5" aria-hidden="true" /></button>
                </div>
              ))}
              {draft.imageUrls.length < MAX_MERCHANDISE_IMAGES && (
                <label className="flex h-24 w-24 cursor-pointer flex-col items-center justify-center gap-1 border-2 border-dashed border-slate-400 text-xs text-slate-600">
                  {busy === 'upload' ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> : <ImagePlus className="h-5 w-5" aria-hidden="true" />}
                  Add image
                  <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple className="sr-only" disabled={busy === 'upload'} onChange={(e) => { void onUpload(e.target.files); e.target.value = ''; }} />
                </label>
              )}
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setDraft(null)} className="border-2 border-slate-950 px-4 py-2 text-sm font-bold cursor-pointer">Cancel</button>
            <button type="button" onClick={() => void onSave()} disabled={busy !== ''} className="inline-flex items-center gap-2 border-2 border-slate-950 bg-slate-950 px-4 py-2 text-sm font-bold text-white cursor-pointer disabled:opacity-60">
              {busy === 'save' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Save className="h-4 w-4" aria-hidden="true" />} Save product
            </button>
          </div>
        </section>
      )}

      <section aria-label="Products" className="border-2 border-slate-950 bg-white">
        {loading ? (
          <p role="status" className="p-6 text-sm text-slate-500">Loading products…</p>
        ) : products.length === 0 ? (
          <p className="p-6 text-sm text-slate-500">No products yet. Use "Add product" to create the first one.</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="border-b-2 border-slate-950 text-left text-xs uppercase text-slate-600">
              <tr><th className="p-3">Product</th><th className="p-3">Price</th><th className="p-3">Status</th><th className="p-3">Stock</th><th className="p-3 sr-only">Actions</th></tr>
            </thead>
            <tbody>
              {products.map((product) => (
                <tr key={product.id} className="border-b border-slate-200 last:border-0">
                  <td className="p-3">
                    <div className="flex items-center gap-3">
                      {product.imageUrls[0] ? <img src={product.imageUrls[0]} alt="" className="h-10 w-10 object-cover border border-slate-200" /> : <div className="h-10 w-10 bg-slate-100 border border-slate-200" />}
                      <div>
                        <p className="font-bold text-slate-900">{product.name}{product.featured && <span className="ml-2 text-[10px] font-mono uppercase text-emerald-700">Featured</span>}</p>
                        <p className="text-xs text-slate-500">{product.category || 'Uncategorised'}</p>
                      </div>
                    </div>
                  </td>
                  <td className="p-3">{formatMerchandisePrice(product.price, product.currencyCode)}</td>
                  <td className="p-3">{STATUS_LABELS[product.status]}</td>
                  <td className="p-3">{product.inStock ? 'In stock' : 'Out of stock'}</td>
                  <td className="p-3">
                    <div className="flex justify-end gap-1">
                      {product.status === 'published' && <a href={`/shop/${product.slug}`} target="_blank" rel="noopener noreferrer" aria-label={`View ${product.name} in the shop`} className="p-2"><ExternalLink className="h-4 w-4" aria-hidden="true" /></a>}
                      <button type="button" onClick={() => openEditor(product)} aria-label={`Edit ${product.name}`} className="p-2 cursor-pointer"><Pencil className="h-4 w-4" aria-hidden="true" /></button>
                      <button type="button" onClick={() => void onDelete(product)} disabled={busy === product.id} aria-label={`Delete ${product.name}`} className="p-2 cursor-pointer text-red-700"><Trash2 className="h-4 w-4" aria-hidden="true" /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
