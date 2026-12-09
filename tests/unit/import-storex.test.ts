import { describe, expect, it } from 'vitest';
import { htmlToDescription, parseProductPage } from '@/lib/import/parse';

/** The lines with text (blank lines between blocks are not checked). */
const lines = (s: string) => s.split('\n').filter(Boolean);

/** A small page shaped like a StoreX shop's: the product and its description in the streamed Next.js data. */
function storexPage() {
  const descHtml = '<h2><strong>Best&nbsp;Cable</strong></h2><p>Fast&nbsp;charging &amp; strong.</p><p><img src="https://media.example.com/d1.webp" alt="Inside"></p><ul><li>Two metres</li><li><b>Braided</b></li></ul>';
  const len = Buffer.byteLength(descHtml, 'utf8').toString(16);
  const product = { title: 'Best Cable', storeId: 'abc123', gallery_folder: 'f00d', gallery: ['1.webp', '2.webp', '3.webp'], price: 650, discountprice: 450,
    variationManager: [{ title: 'Color', values: [{ val: 'Green' }, { val: 'Blue' }] }],
    variationMatrix: [
      { title: 'Green', visibility: true, image: 'g.webp', price: 650, discountprice: 450, variationObj: [{ title: 'Color', val: 'Green' }] },
      { title: 'Blue', visibility: true, image: 'b.webp', price: 700, discountprice: 0, variationObj: [{ title: 'Color', val: 'Blue' }] },
      { title: 'Red', visibility: false, image: 'r.webp', price: 650, discountprice: 450, variationObj: [{ title: 'Color', val: 'Red' }] },
    ] };
  const flight1 = `1:["$","div",null,{"initialDescription":{"data":{"desc":"$2f","shortDesc":"<p>short</p>"}},"initialProduct":{"data":${JSON.stringify(product)}}}]\n`;
  const flight2 = `2f:T${len},${descHtml}`;
  const push = (s: string) => `<script>self.__next_f.push([1,${JSON.stringify(s)}])</script>`;
  return `<html><head><meta property="og:title" content="Best Cable"><meta property="product:price:currency" content="BDT"></head><body>${push(flight1)}${push(flight2)}</body></html>`;
}

describe('product import: StoreX shops', () => {
  it('reads every photo, the sale and regular price and the full description', () => {
    const p = parseProductPage(storexPage(), 'https://shop.example.com/products/best-cable')!;
    expect(p.name).toBe('Best Cable');
    // The gallery, then each colour's own photo (so a colour can show its picture).
    expect(p.images).toEqual(['1', '2', '3', 'g', 'b'].map((n) => `https://media-cdn.storex.dev/abc123/images/products/f00d/${n}.webp`));
    expect(p.price).toBe(450);
    expect(p.compareAt).toBe(650);
    expect(p.colorLabel).toBe('Color');
    expect(p.variants.map((v) => [v.color, v.price, v.image?.split('/').pop()])).toEqual([['Green', 450, 'g.webp'], ['Blue', 700, 'b.webp']]);
    expect(lines(p.description)).toEqual(['# Best Cable', 'Fast charging & strong.', '![Inside](https://media.example.com/d1.webp)', '- Two metres', '- **Braided**']);
  });
});

describe('htmlToDescription: pictures written into the page', () => {
  it('keeps them aside as inline:N (the same picture once) and drops anything that is not a picture', () => {
    const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const inline: string[] = [];
    const out = htmlToDescription(`<p>Look</p><img src="${png}" alt="Top"><p>Again</p><img src="${png}"><img src="data:text/html;base64,PGI+">`, 'https://s.example.com/p/1', inline);
    expect(inline).toEqual([png]);
    expect(lines(out)).toEqual(['Look', '![Top](inline:0)', 'Again', '![](inline:0)']);
  });
});

describe('htmlToDescription', () => {
  it('keeps headings, bold, lists and pictures, and drops everything else', () => {
    const html = '<h3>Size</h3><p>Fits <strong>all</strong><script>x()</script></p><img src="/a.png" alt="A"><p onclick="x">Done</p>';
    expect(lines(htmlToDescription(html, 'https://s.example.com/p/1'))).toEqual(['## Size', 'Fits **all**', '![A](https://s.example.com/a.png)', 'Done']);
  });
});

describe('a StoreX page as the browser drew it (Send to my shop)', () => {
  const pic = (n: string) => `https://media-cdn.storex.dev/shop1/images/products/f00d/${n}.webp`;
  const html = `<html><head><meta property="og:title" content="Gloves"></head><body>
    <div id="stx-image-gallery"><ul><li><img alt="Gloves" src="${pic('1')}"></li><li><img alt="Gloves" src="${pic('2')}"></li></ul>
    <ul><li><img alt="Gloves" src="${pic('1')}"></li></ul></div>
    <div id="stx-product-details__right-wrapper"><h2>Military Gloves</h2>
      <div><strong>PRICE:</strong><span>৳799</span><del>৳ 1250</del><span>451 ৳ off</span></div>
      <div><span>Select Your Color:</span><div><button type="button"><img alt="Army Green" src="${pic('g')}"></button><button type="button"><img alt="Black" src="${pic('b')}"></button></div></div>
      <div><span>Select Your Size:</span><div><button type="button">M</button><button type="button">L</button></div></div>
      <div><strong>STATUS: </strong></div>
      <div class="product-description"><p>✅100% Cash On Delivery</p></div>
    </div>
    <div role="tabpanel"><div class="product-description"><h2>Main Features:</h2><h2></h2><p>✔️ Touch screen</p><p><img src="data:image/webp;base64,UklGRg=="></p></div></div>
  </body></html>`;
  const p = parseProductPage(html, 'https://shop1.com/products/gloves')!;

  it('reads the name, the Taka price with the crossed-out one, and the gallery once each', () => {
    expect(p.name).toBe('Military Gloves');
    expect([p.price, p.compareAt]).toEqual([799, 1250]);
    expect(p.images.slice(0, 2)).toEqual([pic('1'), pic('2')]);
  });

  it('makes one variation per choice, with the colour photos', () => {
    expect([p.colorLabel, p.sizeLabel]).toEqual(['Color', 'Size']);
    expect(p.variants.map((v) => `${v.color}/${v.size}`)).toEqual(['Army Green/M', 'Army Green/L', 'Black/M', 'Black/L']);
    expect(p.variants[2]!.image).toBe(pic('b'));
  });

  it('takes the long description (tab), with its picture kept aside and no empty heading', () => {
    expect(lines(p.description)).toEqual(['# Main Features:', '✔️ Touch screen', '![](inline:0)']);
    expect(p.inlineImages).toHaveLength(1);
  });
});
