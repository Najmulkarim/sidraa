import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { isProductDesign } from '@/lib/product-designs';
import { ProductView } from '../../product-view';

/**
 * Admin → Homepage → Product page → Preview: this product in another design.
 * A separate address so the real product page stays cached; kept out of search.
 */
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function ProductDesignPreview({ params }: { params: Promise<{ slug: string; pd: string }> }) {
  const { slug, pd } = await params;
  if (!isProductDesign(pd)) notFound();
  return <ProductView slug={slug} preview={pd} />;
}
