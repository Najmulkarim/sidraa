import { describe, expect, it } from 'vitest';
import { isProductDesign, PRODUCT_DESIGN_INFO, PRODUCT_DESIGNS } from '@/lib/product-designs';
import { parseStorefront } from '@/lib/storefront';

describe('product page designs', () => {
  it('has the original plus four new designs, each described', () => {
    expect(PRODUCT_DESIGNS[0]).toBe('classic');
    expect(PRODUCT_DESIGNS).toHaveLength(5);
    for (const d of PRODUCT_DESIGNS) expect(PRODUCT_DESIGN_INFO[d].name).toBeTruthy();
  });

  it('every shop starts on the original design', () => {
    expect(parseStorefront(null).product_design).toBe('classic');
    expect(parseStorefront({}).product_design).toBe('classic');
    expect(parseStorefront({ product_design: 'nope' }).product_design).toBe('classic');
    expect(parseStorefront({ product_design: 'deal' }).product_design).toBe('deal');
  });

  it('only known designs pass the check', () => {
    expect(isProductDesign('editorial')).toBe(true);
    expect(isProductDesign('x')).toBe(false);
    expect(isProductDesign(undefined)).toBe(false);
  });
});
