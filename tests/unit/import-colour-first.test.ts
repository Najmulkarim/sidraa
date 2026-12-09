import { describe, expect, it } from 'vitest';
import { colourFirst, type ImportedProduct } from '@/lib/import/parse';

const base = (over: Partial<ImportedProduct>): ImportedProduct => ({
  name: 'Set', description: '', price: 1240, compareAt: null, images: [], colorLabel: null, sizeLabel: null, option3Label: null, variants: [], ...over,
});
const v = (color: string, size: string, option3 = '') => ({ color, size, option3, price: null, image: null });

describe('colourFirst', () => {
  it('moves Color to the first slot when the page lists Size first', () => {
    const p = base({ colorLabel: 'Size', sizeLabel: 'Color', variants: [v('S', 'Red'), v('M', 'White')] });
    colourFirst(p);
    expect([p.colorLabel, p.sizeLabel]).toEqual(['Color', 'Size']);
    expect(p.variants.map((x) => [x.color, x.size])).toEqual([['Red', 'S'], ['White', 'M']]);
  });

  it('also finds Colour in the third slot', () => {
    const p = base({ colorLabel: 'Style', sizeLabel: 'Size', option3Label: 'Colour', variants: [v('A', 'S', 'Blue')] });
    colourFirst(p);
    expect([p.colorLabel, p.sizeLabel, p.option3Label]).toEqual(['Colour', 'Size', 'Style']);
    expect(p.variants[0]).toMatchObject({ color: 'Blue', size: 'S', option3: 'A' });
  });

  it('leaves products alone when Color is already first or there is no colour', () => {
    const a = base({ colorLabel: 'Color', sizeLabel: 'Size', variants: [v('Red', 'S')] });
    colourFirst(a);
    expect(a.variants[0]).toMatchObject({ color: 'Red', size: 'S' });
    const b = base({ colorLabel: 'Style', sizeLabel: 'Size', variants: [v('A', 'S')] });
    colourFirst(b);
    expect([b.colorLabel, b.sizeLabel]).toEqual(['Style', 'Size']);
  });
});
