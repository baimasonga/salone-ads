import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Loader2, MessageCircle, ShoppingBag, Star } from 'lucide-react';
import {
  fetchMerchandiseBySlug,
  fetchPublishedMerchandise,
  formatMerchandisePrice,
  type MerchandiseProduct,
  whatsappEnquiryUrl,
} from '../lib/merchandiseApi';

function ShopHeader({ backTo, backLabel }: { backTo: string; backLabel: string }) {
  return (
    <header className="bg-white border-b border-[#0F172A] px-6 py-4 flex items-center justify-between">
      <Link to={backTo} className="flex items-center gap-2 text-[#0F172A] font-display font-black tracking-widest uppercase text-sm">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> {backLabel}
      </Link>
      <span className="text-xs font-mono uppercase tracking-widest text-emerald-700 flex items-center gap-1.5">
        <ShoppingBag className="h-3.5 w-3.5" aria-hidden="true" /> iDerra Shop
      </span>
    </header>
  );
}

function ProductImage({ product, className }: { product: MerchandiseProduct; className: string }) {
  const src = product.imageUrls[0];
  if (!src) {
    return (
      <div className={`${className} flex items-center justify-center bg-slate-100`}>
        <ShoppingBag className="h-10 w-10 text-slate-300" aria-hidden="true" />
      </div>
    );
  }
  return <img src={src} alt={product.name} loading="lazy" decoding="async" className={`${className} object-cover bg-slate-100`} />;
}

function StockBadge({ inStock }: { inStock: boolean }) {
  return inStock
    ? <span className="bg-emerald-50 border border-emerald-200 text-emerald-700 font-mono text-[10px] font-bold uppercase tracking-wider px-2 py-0.5">In stock</span>
    : <span className="bg-slate-100 border border-slate-200 text-slate-500 font-mono text-[10px] font-bold uppercase tracking-wider px-2 py-0.5">Out of stock</span>;
}

// Public merchandise showcase: products iDerra sells. Display only.
export function ShopPage() {
  const [products, setProducts] = useState<MerchandiseProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [active, setActive] = useState('all');

  useEffect(() => {
    document.title = 'Shop | iDerra';
    fetchPublishedMerchandise()
      .then(setProducts)
      .catch(() => setFailed(true))
      .finally(() => setLoading(false));
  }, []);

  const categories = useMemo(() => {
    const set = new Set<string>();
    products.forEach((product) => product.category && set.add(product.category));
    return ['all', ...Array.from(set).sort()];
  }, [products]);

  const shown = active === 'all' ? products : products.filter((product) => product.category === active);

  return (
    <div className="min-h-screen bg-[#F8FAFC] border-4 md:border-8 border-[#0F172A]">
      <ShopHeader backTo="/" backLabel="iDerra" />
      <main id="main-content" className="max-w-6xl mx-auto px-6 py-10">
        <span className="font-mono text-[11px] uppercase tracking-widest text-emerald-700">Merchandise</span>
        <h1 className="font-display font-extrabold text-3xl sm:text-4xl text-slate-900 tracking-tight mt-1">Shop iDerra</h1>
        <p className="text-sm text-slate-500 mt-2 max-w-2xl">Products available from iDerra. Tap a product for details and how to get it.</p>

        {categories.length > 2 && (
          <div className="mt-6 flex flex-wrap gap-2" role="group" aria-label="Filter by category">
            {categories.map((category) => (
              <button
                key={category}
                type="button"
                aria-pressed={active === category}
                onClick={() => setActive(category)}
                className={`font-mono text-[11px] font-bold uppercase tracking-widest px-3 py-1.5 border cursor-pointer transition-colors ${active === category ? 'bg-[#0F172A] text-white border-[#0F172A]' : 'bg-white text-slate-500 border-slate-200 hover:border-[#0F172A]'}`}
              >
                {category === 'all' ? 'All' : category}
              </button>
            ))}
          </div>
        )}

        {loading && (
          <div role="status" className="flex items-center gap-2 text-slate-400 text-sm py-20 justify-center">
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> Loading products…
          </div>
        )}

        {!loading && (failed || shown.length === 0) && (
          <div className="bg-white border border-slate-200 p-12 text-center mt-8">
            <ShoppingBag className="h-8 w-8 text-slate-400 mx-auto" aria-hidden="true" />
            <h2 className="font-display font-bold text-lg text-slate-900 mt-4">{failed ? 'The shop could not be loaded' : 'No products yet'}</h2>
            <p className="text-sm text-slate-500 mt-1.5">{failed ? 'Please check your connection and try again.' : 'New iDerra merchandise is coming soon.'}</p>
          </div>
        )}

        {!loading && !failed && shown.length > 0 && (
          <ul className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {shown.map((product) => (
              <li key={product.id}>
                <Link to={`/shop/${product.slug}`} className="group block bg-white border border-[#0F172A] hover:-translate-y-0.5 transition-transform h-full">
                  <div className="relative border-b border-[#0F172A]">
                    <ProductImage product={product} className="w-full aspect-square" />
                    {product.featured && (
                      <span className="absolute top-3 left-3 bg-[#0F172A] text-white font-mono text-[10px] font-bold uppercase tracking-wider px-2 py-1 flex items-center gap-1">
                        <Star className="h-3 w-3" aria-hidden="true" /> Featured
                      </span>
                    )}
                  </div>
                  <div className="p-4">
                    <div className="flex items-center gap-2 flex-wrap">
                      {product.category && <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-500">{product.category}</span>}
                      <StockBadge inStock={product.inStock} />
                    </div>
                    <h2 className="font-display font-bold text-slate-900 text-base mt-2 leading-snug group-hover:text-emerald-700 transition-colors">{product.name}</h2>
                    <p className="font-display font-extrabold text-slate-900 mt-1">{formatMerchandisePrice(product.price, product.currencyCode)}</p>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}

export function ShopProductPage() {
  const { slug = '' } = useParams();
  const [product, setProduct] = useState<MerchandiseProduct | null>(null);
  const [loading, setLoading] = useState(true);
  const [imageIndex, setImageIndex] = useState(0);

  useEffect(() => {
    setLoading(true);
    setImageIndex(0);
    fetchMerchandiseBySlug(slug)
      .then((found) => {
        setProduct(found);
        document.title = found ? `${found.name} | iDerra Shop` : 'Product not found | iDerra';
      })
      .catch(() => setProduct(null))
      .finally(() => setLoading(false));
  }, [slug]);

  const enquiryUrl = product ? whatsappEnquiryUrl(product, window.location.origin) : null;
  const images = product?.imageUrls ?? [];

  return (
    <div className="min-h-screen bg-[#F8FAFC] border-4 md:border-8 border-[#0F172A]">
      <ShopHeader backTo="/shop" backLabel="All products" />
      <main id="main-content" className="max-w-5xl mx-auto px-6 py-10">
        {loading && (
          <div role="status" className="flex items-center gap-2 text-slate-400 text-sm py-20 justify-center">
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> Loading product…
          </div>
        )}

        {!loading && !product && (
          <div className="bg-white border border-slate-200 p-12 text-center">
            <h1 className="font-display font-bold text-lg text-slate-900">Product not found</h1>
            <p className="text-sm text-slate-500 mt-1.5">It may no longer be available.</p>
            <Link to="/shop" className="btn-geometric mt-5 inline-flex">Back to the shop</Link>
          </div>
        )}

        {!loading && product && (
          <article className="grid gap-8 md:grid-cols-2">
            <div>
              <div className="border border-[#0F172A] bg-white">
                {images.length > 0
                  ? <img src={images[imageIndex]} alt={product.name} className="w-full aspect-square object-cover bg-slate-100" />
                  : <ProductImage product={product} className="w-full aspect-square" />}
              </div>
              {images.length > 1 && (
                <div className="mt-3 flex gap-2 flex-wrap">
                  {images.map((url, index) => (
                    <button
                      key={url}
                      type="button"
                      onClick={() => setImageIndex(index)}
                      aria-label={`Show image ${index + 1} of ${images.length}`}
                      aria-pressed={index === imageIndex}
                      className={`h-16 w-16 border-2 cursor-pointer ${index === imageIndex ? 'border-[#0F172A]' : 'border-slate-200'}`}
                    >
                      <img src={url} alt="" className="h-full w-full object-cover" />
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div>
              {product.category && <span className="font-mono text-[11px] uppercase tracking-widest text-emerald-700">{product.category}</span>}
              <h1 className="font-display font-extrabold text-3xl text-slate-900 tracking-tight mt-1">{product.name}</h1>
              <p className="font-display font-extrabold text-2xl text-slate-900 mt-3">{formatMerchandisePrice(product.price, product.currencyCode)}</p>
              <div className="mt-3"><StockBadge inStock={product.inStock} /></div>
              {product.description && <p className="text-sm text-slate-600 mt-6 whitespace-pre-line leading-relaxed">{product.description}</p>}
              <div className="mt-8 border-t border-slate-200 pt-6">
                {enquiryUrl ? (
                  <a href={enquiryUrl} target="_blank" rel="noopener noreferrer" className="btn-geometric inline-flex items-center gap-2">
                    <MessageCircle className="h-4 w-4" aria-hidden="true" /> Ask about this on WhatsApp
                  </a>
                ) : (
                  <p className="text-sm text-slate-500">Available from iDerra. Contact the iDerra team to get this product.</p>
                )}
              </div>
            </div>
          </article>
        )}
      </main>
    </div>
  );
}
