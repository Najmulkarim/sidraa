/**
 * Product page designs. A shop picks one in Admin → Homepage → Product page;
 * it is kept in store_settings.storefront.product_design. "classic" is the
 * original page and the default for every shop.
 */
export const PRODUCT_DESIGNS = ['classic', 'simple', 'boutique', 'deal', 'editorial'] as const;
export type ProductDesign = (typeof PRODUCT_DESIGNS)[number];

export const PRODUCT_DESIGN_INFO: Record<ProductDesign, { name: string; text: string; best: string }> = {
  classic: { name: 'Classic', text: 'Photos with thumbnails on the side, details in the middle and a buy box on the right.', best: 'Every shop (the original design)' },
  simple: { name: 'Simple', text: 'Photo with thumbnails under it, a clear price with the saving, Add to cart and Buy now one under the other, then the details in a box.', best: 'Accessories, gadgets and quick buyers' },
  boutique: { name: 'Boutique', text: 'Big photo, elegant title, round option buttons and the details folded into tidy sections.', best: 'Fashion and premium brands' },
  deal: { name: 'Deal', text: 'A bold price panel with the discount, delivery charges in view, big order buttons plus WhatsApp and Call.', best: 'Facebook ad shoppers and offers' },
  editorial: { name: 'Editorial', text: 'Every photo large, one under the other, with the price and buttons staying beside them as you scroll.', best: 'Products with many good photos' },
};

export function isProductDesign(v: unknown): v is ProductDesign {
  return typeof v === 'string' && (PRODUCT_DESIGNS as readonly string[]).includes(v);
}
