import { availability } from '@/lib/catalog-labels';
import type { ReactNode } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AddToCart } from '@/components/shop/AddToCart';
import { Gallery } from '@/components/shop/Gallery';
import { VariantImageProvider } from '@/components/shop/VariantImage';
import { MarketCard } from '@/components/shop/home/MarketSections';
import { getProductBySlug, getProductReviews, getRelatedProducts, getSettings, getZones, priceRange, totalStock, variantPrice, visibleImages } from '@/lib/catalog';
import { freeDelivery } from '@/lib/delivery';
import { imageUrl, SITE_URL } from '@/lib/env';
import { parseStorefront } from '@/lib/storefront';
import { discountBadge, formatTaka, toNumber } from '@/lib/format';
import { hasMoreAfter, parseDescription, plainDescription } from '@/lib/product-content';
import { DescriptionFlow } from '@/components/shop/DescriptionParts';
import { SeeMore } from '@/components/shop/SeeMore';
import { Icon } from '@/components/icons';
import { ProductReviews } from '@/components/shop/ProductReviews';
import { Stars } from '@/components/shop/Stars';
import { ProductNote } from '@/components/shop/ProductNote';
import { type ProductDesign } from '@/lib/product-designs';

/**
 * The product page itself, in the design chosen in Admin → Homepage → Product page.
 * page.tsx shows it (cached); preview/[pd] shows it in another design for the admin.
 */
export async function ProductView({ slug, preview }: { slug: string; preview?: ProductDesign }) {
  const [product, settings, zones] = await Promise.all([getProductBySlug(slug), getSettings(), getZones()]);
  if (!product) notFound();

  const [related, reviews] = await Promise.all([getRelatedProducts(product.id, product.category_id, 10), getProductReviews(product.id)]);
  const variants = product.variants
    .filter((v) => v.is_active)
    .map((v) => ({ id: v.id, color: v.color, size: v.size, option3: v.option3 ?? '', image_path: v.image_path ?? null, price: variantPrice(product, v), stock: v.stock, sku: v.sku }));
  const { min, max } = priceRange(product);
  const avail = availability(product.stock_out_mode, totalStock(product), product.preorder_days);
  const compare = product.compare_at_price === null ? null : toNumber(product.compare_at_price);
  const percentOff = compare !== null && compare > min ? Math.round((1 - min / compare) * 100) : 0;
  const content = parseDescription(product.description);
  const images = visibleImages(product);
  const productUrl = `${SITE_URL}/product/${product.slug}`;
  const activeZones = zones.filter((z) => z.is_active !== false);
  const free = freeDelivery(activeZones);
  const storefront = parseStorefront(settings.storefront);
  // The shop's chosen product page design, or the one the admin is previewing.
  const design = preview ?? storefront.product_design;

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    description: plainDescription(product.description) || undefined,
    sku: product.sku,
    image: images.map((i) => imageUrl(i.storage_path)).filter(Boolean),
    brand: { '@type': 'Brand', name: settings.store_name },
    offers: {
      '@type': 'AggregateOffer',
      priceCurrency: 'BDT',
      lowPrice: min,
      highPrice: max,
      offerCount: variants.length,
      availability: avail.state === 'in_stock' ? 'https://schema.org/InStock' : avail.state === 'preorder' ? 'https://schema.org/PreOrder' : 'https://schema.org/OutOfStock',
      url: productUrl,
    },
    // Only real, approved reviews.
    ...(product.rating_count > 0 && product.rating_avg !== null
      ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: Number(product.rating_avg), reviewCount: product.rating_count, bestRating: 5, worstRating: 1 } }
      : {}),
  };

  const header = (
    <header className="space-y-2">
      {product.category && (
        <Link href={`/category/${product.category.slug}`} className={design === 'boutique' || design === 'editorial' ? 'text-[12px] font-semibold uppercase tracking-[0.16em] text-muted hover:text-ink' : 'text-[13px] font-semibold text-brand-ink hover:underline'}>
          {design === 'classic' ? `Visit the ${product.category.name} collection` : product.category.name}
        </Link>
      )}
      <h1 className={HEADING[design]}>{product.name}</h1>
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-muted">
        {product.sku && (
          <span>
            SKU: <span className="font-mono font-semibold text-ink">{product.sku}</span>
          </span>
        )}
        {avail.state === 'preorder' ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-brand px-3 py-1 text-[13px] font-bold text-white shadow-sm"><Icon name="clock" size={14} /> {avail.text}</span>
        ) : (
          <span className={avail.state === 'in_stock' ? 'text-ok' : 'text-bad'}>{avail.text}</span>
        )}
        {product.rating_count > 0 && <a href="#reviews" className="hover:underline"><Stars avg={product.rating_avg} count={product.rating_count} size={14} /></a>}
      </p>
    </header>
  );

  const delivery = activeZones.length > 0 && (
    <div className="space-y-1">
      <p className="font-semibold text-ink">Delivery</p>
      <ul className="space-y-0.5">
        {activeZones.map((z) => (
          <li key={z.id} className="flex justify-between gap-2">
            <span>{z.name}{z.eta_text ? <span className="text-muted"> · {z.eta_text}</span> : null}</span>
            <span className="shrink-0 font-semibold">{formatTaka(z.charge)}</span>
          </li>
        ))}
      </ul>
      {free && <p className="font-semibold text-ok">FREE delivery {free.text}</p>}
    </div>
  );

  const note = <ProductNote note={product.note_mode === 'none' ? null : product.note_mode === 'own' ? product.note : settings.product_note} />;
  const hasSpecs = content.specs.length > 0 || !!product.category || !!product.sku;
  const specTable = (
    <table className="w-full overflow-hidden rounded-xl border border-line text-[14px]">
      <tbody>
        {content.specs.map(([k, v]) => (
          <tr key={k} className="border-b border-line last:border-0">
            <th scope="row" className="w-2/5 bg-soft px-3 py-2.5 text-left font-semibold">{k}</th>
            <td className="px-3 py-2.5">{v}</td>
          </tr>
        ))}
        {product.category && (
          <tr className="border-b border-line last:border-0">
            <th scope="row" className="w-2/5 bg-soft px-3 py-2.5 text-left font-semibold">Category</th>
            <td className="px-3 py-2.5"><Link href={`/category/${product.category.slug}`} className="text-brand-ink hover:underline">{product.category.name}</Link></td>
          </tr>
        )}
        {product.sku && (
          <tr className="border-b border-line last:border-0">
            <th scope="row" className="w-2/5 bg-soft px-3 py-2.5 text-left font-semibold">SKU</th>
            <td className="px-3 py-2.5 font-mono">{product.sku}</td>
          </tr>
        )}
      </tbody>
    </table>
  );
  const termsText = (
    <div className="grid gap-3 text-[13px] sm:grid-cols-2">
      <div>
        <p className="font-semibold">Cash on delivery</p>
        <p className="mt-0.5 text-muted">{settings.cod_terms}</p>
      </div>
      <div>
        <p className="font-semibold">Returns</p>
        <p className="mt-0.5 text-muted">
          Tell us within {settings.return_policy_days} day{settings.return_policy_days === 1 ? '' : 's'} of delivery. <Link href="/info/returns" className="underline">Return policy</Link>
        </p>
      </div>
    </div>
  );

  const details = (
    <>
      {note}
      {content.flow.length > 0 && (
        <section>
          <h2 className="mb-3 text-lg font-bold">About this item</h2>
          <SeeMore show={4} total={content.bullets.length} more={hasMoreAfter(content.flow, 4)}>
            <DescriptionFlow flow={content.flow} />
          </SeeMore>
        </section>
      )}
      {hasSpecs && (
        <section>
          <h2 className="mb-3 text-lg font-bold">Product details</h2>
          {specTable}
        </section>
      )}
      <section className="card p-4">{termsText}</section>
    </>
  );

  // Boutique and Editorial: the same details folded into sections that open on a tap.
  const fold = (title: string, body: ReactNode, open = false) => (
    <details open={open} className="group border-b border-line py-1 [&_summary::-webkit-details-marker]:hidden">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 py-3.5 text-[14px] font-semibold uppercase tracking-[0.1em]">
        {title}
        <span aria-hidden="true" className="text-xl font-light leading-none transition group-open:rotate-45">+</span>
      </summary>
      <div className="pb-5">{body}</div>
    </details>
  );
  const foldedDetails = (
    <div className="space-y-4">
      {note}
      <div className="border-t border-line">
        {content.flow.length > 0 && fold('Description', <DescriptionFlow flow={content.flow} />, true)}
        {hasSpecs && fold('Product details', specTable)}
        {fold('Payment & returns', termsText)}
      </div>
    </div>
  );

  // Simple and Deal: the details sit under the photos and buy side, across the page.
  const wideDetails = (
    <section className={`mt-10 ${design === 'simple' ? 'card overflow-hidden' : ''}`}>
      {design === 'simple' ? (
        <div className="border-b border-line bg-soft/60 text-center"><h2 className="inline-block border-b-2 border-brand px-5 py-3.5 text-[15px] font-bold">Product details</h2></div>
      ) : (
        <h2 className="section-title mb-5">Product details</h2>
      )}
      {/* The description first, then the category/SKU table, then payment & returns. */}
      <div className={`space-y-8 ${design === 'simple' ? 'p-5 md:p-8' : ''}`}>
        <div className="min-w-0 space-y-6">
          {note}
          {/* Pictures centred at half the width: a full-width stretch blurs them. */}
          {content.flow.length > 0 ? <div className="[&_img]:mx-auto md:[&_img]:w-1/2"><DescriptionFlow flow={content.flow} /></div> : <p className="text-muted">No description yet.</p>}
        </div>
        <div className="space-y-5 border-t border-line pt-6">
          {hasSpecs && <div className="min-w-0">{specTable}</div>}
          <div className={`min-w-0 ${design === 'deal' ? 'card p-4' : 'rounded-xl bg-soft p-4'}`}>{termsText}</div>
        </div>
      </div>
    </section>
  );

  return (
    <div className="container-page py-5 md:py-8">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />

      <nav className={`mb-4 text-[13px] text-muted md:mb-6 ${storefront.layout.breadcrumbs ? '' : 'sr-only'}`} aria-label="Breadcrumb">
        <ol className="flex flex-wrap items-center gap-1">
          <li><Link href="/" className="hover:text-ink">Home</Link> ›</li>
          {product.category && (
            <li><Link href={`/category/${product.category.slug}`} className="hover:text-ink">{product.category.name}</Link> ›</li>
          )}
          <li aria-current="page" className="line-clamp-1 text-ink">{product.name}</li>
        </ol>
      </nav>

      <VariantImageProvider>
        {/* minmax(0, …) columns: the thumbnail strip scrolls instead of widening the page. */}
        <div className={GRID[design]}>
          {design === 'simple' ? (
            <div className="card min-w-0 self-start p-3"><Gallery images={images} name={product.name} badge={discountBadge(min, compare, product.discount_style)} layout="below" /></div>
          ) : (
            <Gallery images={images} name={product.name} badge={discountBadge(min, compare, product.discount_style)} layout={design === 'editorial' ? 'stack' : 'side'} />
          )}

          <div className={SIDE[design]}>

          {variants.length > 0 ? (
            <AddToCart
              productId={product.id}
              productName={product.name}
              productSlug={product.slug}
              imagePath={images[0]?.storage_path ?? null}
              compareAt={compare}
              // "Sale ongoing": the shopper just sees it in stock.
              variants={product.stock_out_mode === 'continue' ? variants.map((v) => ({ ...v, stock: Math.max(v.stock, 99) })) : variants}
              preorderDays={product.stock_out_mode === 'preorder' ? (product.preorder_days ?? 7) : null}
              labels={{ color_label: product.color_label, size_label: product.size_label, option3_label: product.option3_label }}
              imageOrder={images.map((i) => i.storage_path)}
              keepOrder={product.variants.some((v) => v.sort_order > 0)}
              header={header}
              details={design === 'classic' ? details : design === 'boutique' || design === 'editorial' ? foldedDetails : undefined}
              delivery={delivery || null}
              shopPhone={settings.phone}
              returnDays={settings.return_policy_days}
              shareUrl={productUrl}
              design={design}
            />
          ) : (
            <div className="space-y-6">
              {header}
              <p className="card p-4 text-muted">This product is not available right now.</p>
              {design === 'classic' ? details : design === 'boutique' || design === 'editorial' ? foldedDetails : null}
            </div>
          )}
          </div>
        </div>
        {(design === 'simple' || design === 'deal') && wideDetails}
      </VariantImageProvider>

      {<ProductReviews product={product} reviews={reviews} />}

      {related.length > 0 && (
        <section className="mt-14 border-t border-line pt-8">
          <h2 className="section-title mb-5">Products related to this item</h2>
          {/* Same cards as the home page and listings: 5 per row on wide screens. */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 xl:grid-cols-5">
            {(related.length > 5 ? related.slice(0, Math.floor(related.length / 5) * 5) : related).map((p) => <MarketCard key={p.id} product={p} />)}
          </div>
        </section>
      )}
    </div>
  );
}

/** The product page's columns, per design (src/lib/product-designs.ts). minmax(0, …): the thumbnail strip scrolls instead of widening the page. */
const GRID: Record<ProductDesign, string> = {
  classic: 'grid grid-cols-[minmax(0,1fr)] gap-6 md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] md:gap-8 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]',
  simple: 'grid grid-cols-[minmax(0,1fr)] gap-6 md:grid-cols-2 md:gap-8',
  boutique: 'grid grid-cols-[minmax(0,1fr)] gap-6 md:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] md:gap-10 xl:gap-14',
  deal: 'grid grid-cols-[minmax(0,1fr)] gap-6 md:grid-cols-2 md:gap-8',
  editorial: 'grid grid-cols-[minmax(0,1fr)] gap-6 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] md:gap-10',
};

/** The buy side's wrapper. */
const SIDE: Record<ProductDesign, string> = {
  classic: 'min-w-0',
  simple: 'card min-w-0 self-start p-4 sm:p-6',
  boutique: 'min-w-0 md:pt-2',
  deal: 'min-w-0',
  editorial: 'min-w-0 self-start md:sticky md:top-24',
};

const HEADING: Record<ProductDesign, string> = {
  classic: 'font-display text-[1.9rem] font-semibold leading-[1.1] sm:text-[2.3rem]',
  simple: 'text-[1.5rem] font-bold leading-tight sm:text-[1.75rem]',
  boutique: 'font-display text-[2rem] font-medium leading-[1.08] tracking-tight sm:text-[2.6rem]',
  deal: 'text-[1.55rem] font-extrabold leading-tight sm:text-[1.9rem]',
  editorial: 'font-display text-[1.7rem] font-medium leading-[1.1] sm:text-[2.1rem]',
};
