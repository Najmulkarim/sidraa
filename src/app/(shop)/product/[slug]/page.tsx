import type { Metadata } from 'next';
import { getProductBySlug } from '@/lib/catalog';
import { plainDescription } from '@/lib/product-content';
import { ProductView } from './product-view';

export const revalidate = 300;

type Props = { params: Promise<{ slug: string }> };

/**
 * No pages at build time; each product page is rendered on its first visit
 * and then served from the cache (ISR) until it expires or an order / admin
 * save revalidates it. Without this the route renders on every request.
 */
export async function generateStaticParams(): Promise<{ slug: string }[]> {
  return [];
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const p = await getProductBySlug(slug);
  if (!p) return { title: 'Not found' };
  const description = p.seo_description || plainDescription(p.description, 160) || `Buy ${p.name} with cash on delivery.`;
  return {
    title: p.seo_title ?? p.name,
    description,
    alternates: { canonical: `/product/${p.slug}` },
    // The shared-link picture comes from opengraph-image.tsx (fixed size, so Facebook shows it at once).
    openGraph: { type: 'website', siteName: 'Sidraa', title: p.seo_title ?? p.name, description, url: `/product/${p.slug}` },
  };
}

export default async function ProductPage({ params }: Props) {
  const { slug } = await params;
  return <ProductView slug={slug} />;
}
