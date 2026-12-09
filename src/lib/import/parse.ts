/**
 * Reads a product out of a web page. Pure, so it is unit tested. Sites describe
 * products in a few standard ways; the first one found wins and the page's
 * social tags fill what is missing. Anything not found is left empty for staff.
 */
export type ImportedVariant = { color: string; size: string; option3: string; price: number | null; image: string | null };
export type ImportedProduct = {
  name: string;
  description: string;
  /**
   * Pictures written into the description itself (data:image/…;base64), kept
   * out of the text: the description shows them as ![alt](inline:N).
   */
  inlineImages?: string[];
  /** In Taka only: another currency is not converted, so it stays null. */
  price: number | null;
  /** The regular price when the page shows a lower sale price (in Taka), else null. */
  compareAt?: number | null;
  images: string[];
  colorLabel: string | null;
  sizeLabel: string | null;
  option3Label: string | null;
  variants: ImportedVariant[];
  /** The page itself shows its prices in Taka (৳), whatever its address. */
  taka?: boolean;
};

const MAX_IMAGES = 12;
const MAX_VARIANTS = 50;

function decode(s: string): string {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
}

export function plainText(html: string): string {
  return decode(html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<(br|\/p|\/li|\/div)\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' '))
    .replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();
}

function absolute(u: unknown, base: string): string | null {
  if (typeof u !== 'string' || !u.trim()) return null;
  try {
    const url = new URL(decode(u.trim()), base);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

function money(v: unknown): number | null {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v.replace(/[^0-9.]/g, '')) : NaN;
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null;
}

const unique = <T,>(a: T[]) => [...new Set(a)];

/** Every object in a parsed JSON value. */
function* walk(v: unknown, depth = 0): Generator<Record<string, unknown>> {
  if (!v || typeof v !== 'object' || depth > 12) return;
  if (Array.isArray(v)) {
    for (const x of v) yield* walk(x, depth + 1);
    return;
  }
  yield v as Record<string, unknown>;
  for (const x of Object.values(v)) yield* walk(x, depth + 1);
}

function scripts(html: string, test: RegExp): unknown[] {
  const out: unknown[] = [];
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    if (!test.test(m[1] ?? '')) continue;
    try {
      out.push(JSON.parse(m[2] ?? ''));
    } catch { /* not valid JSON: skip this block */ }
  }
  return out;
}

function meta(html: string, ...names: string[]): string | null {
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    const key = /\b(?:property|name)\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1]?.toLowerCase();
    if (key && names.includes(key)) {
      const c = /\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(tag);
      const value = c?.[1] ?? c?.[2];
      if (value?.trim()) return decode(value.trim());
    }
  }
  return null;
}

const empty = (name: string): ImportedProduct => ({ name, description: '', price: null, compareAt: null, images: [], colorLabel: null, sizeLabel: null, option3Label: null, variants: [] });

/**
 * An HTML description in the shop's own format: "# " / "## " headings,
 * **bold**, "- " list lines and pictures as ![alt](link) on their own line.
 * Everything else becomes plain text; nothing typed on the page stays HTML.
 */
/** Pictures embedded in a description, at most this many. */
const MAX_INLINE = 20;
const INLINE_SRC = /^data:image\/(png|jpe?g|webp|avif);base64,[A-Za-z0-9+/=\s]+$/i;

export function htmlToDescription(html: string, base: string, inline?: string[]): string {
  let s = html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/\r\n?/g, '\n').replace(/\n/g, ' ');
  // Pictures first: their links must survive the tag removal.
  s = s.replace(/<img\b[^>]*>/gi, (tag) => {
    const src = /\b(?:data-src|src)\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1];
    const alt = (/\balt\s*=\s*["']([^"']*)["']/i.exec(tag)?.[1] ?? '').replace(/[[\]\n]/g, '').slice(0, 120);
    // A picture written into the page itself: kept aside (same picture once), shown as inline:N.
    if (inline && src && INLINE_SRC.test(src)) {
      let n = inline.indexOf(src);
      if (n < 0 && inline.length < MAX_INLINE) n = inline.push(src) - 1;
      return n >= 0 ? `\n![${decode(alt)}](inline:${n})\n` : ' ';
    }
    const link = absolute(src, base);
    return link ? `\n![${decode(alt)}](${link})\n` : ' ';
  });
  s = s
    .replace(/<h([1-2])\b[^>]*>([\s\S]*?)<\/h\1>/gi, (_m, _l, t: string) => `\n# ${t.replace(/<[^>]+>/g, '')}\n`)
    .replace(/<h([3-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi, (_m, _l, t: string) => `\n## ${t.replace(/<[^>]+>/g, '')}\n`)
    .replace(/<(strong|b)\b[^>]*>([\s\S]*?)<\/\1>/gi, (_m, _t, t: string) => {
      const inner = t.replace(/<[^>]+>/g, '');
      return inner.trim() ? `**${inner.trim()}**` : inner;
    })
    .replace(/<li\b[^>]*>/gi, '\n- ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|ul|ol|tr|table|section|blockquote)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  return decode(s)
    .split('\n')
    .map((l) => l.replace(/[ \t ]+/g, ' ').trim())
    // A heading keeps its mark; bold marks inside a heading are dropped.
    .map((l) => (/^#{1,2} /.test(l) ? l.replace(/\*\*/g, '') : l))
    // An empty list line or an empty heading (<h2></h2>) says nothing.
    .filter((l) => l !== '-' && !/^#{1,2}$/.test(l))
    .filter((l, i, all) => l !== '' || (i > 0 && all[i - 1] !== ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** The text a Next.js page streams to the browser (self.__next_f), joined. */
function nextFlight(html: string): string {
  // Read by hand, not with one pattern: a piece can be tens of MB (pictures written
  // into the page), and a pattern that long runs out of stack.
  const START = 'self.__next_f.push([1,"';
  const parts: string[] = [];
  let from = 0;
  for (;;) {
    const at = html.indexOf(START, from);
    if (at < 0) break;
    const open = at + START.length - 1; // the opening quote
    let i = open + 1;
    while (i < html.length) {
      const ch = html.charCodeAt(i);
      if (ch === 92 /* \ */) i += 2;
      else if (ch === 34 /* " */) break;
      else i++;
    }
    try {
      parts.push(JSON.parse(html.slice(open, i + 1)) as string);
    } catch { /* a broken piece: skip it */ }
    from = i + 1;
  }
  return parts.join('');
}

/** The JSON object that starts at `at` (a "{"), read to its matching "}". */
function objectAt(text: string, at: number): unknown {
  if (text[at] !== '{') return null;
  let depth = 0;
  let inString = false;
  for (let i = at; i < text.length && i - at < 2_000_000; i++) {
    const ch = text[i];
    if (inString) {
      if (ch === '\\') i++;
      else if (ch === '"') inString = false;
    } else if (ch === '"') inString = true;
    else if (ch === '{') depth++;
    else if (ch === '}' && --depth === 0) {
      try {
        return JSON.parse(text.slice(at, i + 1));
      } catch {
        return null;
      }
    }
  }
  return null;
}

/** A "$2f" reference in the streamed data: the text row it points to ("2f:T<length>,<text>"). */
function flightText(flight: string, ref: string): string | null {
  const id = /^\$([0-9a-f]+)$/i.exec(ref)?.[1];
  if (!id) return null;
  const m = new RegExp(`(?:^|\\n)${id}:T([0-9a-f]+),`, 'i').exec(flight);
  if (!m) return null;
  const length = parseInt(m[1]!, 16);
  return Buffer.from(flight.slice(m.index + m[0].length), 'utf8').subarray(0, length).toString('utf8');
}

/**
 * StoreX shops (Next.js): the product and its description travel in the
 * streamed page data, not in the usual tags. Photos are file names in
 * `gallery`, kept in the shop's folder on media-cdn.storex.dev.
 */
function fromStorex(html: string, base: string): ImportedProduct | null {
  if (!/initialProduct/.test(html)) return null;
  const flight = nextFlight(html);
  const key = '"initialProduct":{"data":';
  const at = flight.indexOf(key);
  if (at < 0) return null;
  const data = objectAt(flight, at + key.length) as Record<string, unknown> | null;
  if (!data || typeof data.title !== 'string') return null;
  const p = empty(data.title);
  const store = typeof data.storeId === 'string' && /^[\w-]+$/.test(data.storeId) ? data.storeId : null;
  const folder = typeof data.gallery_folder === 'string' && /^[\w-]+$/.test(data.gallery_folder) ? data.gallery_folder : null;
  const files = (Array.isArray(data.gallery) ? data.gallery : []).filter((f): f is string => typeof f === 'string' && /^[\w.()-]+$/.test(f));
  const photo = (f: unknown) => (store && folder && typeof f === 'string' && /^[\w.()-]+$/.test(f) ? `https://media-cdn.storex.dev/${store}/images/products/${folder}/${f}` : null);
  p.images = files.map(photo).filter((u): u is string => !!u);
  const regular = money(data.price);
  const sale = money(data.discountprice);
  const priceOf = (r: number | null, s: number | null) => (s && r && s < r ? s : r ?? s);
  p.price = priceOf(regular, sale);
  p.compareAt = sale && regular && sale < regular ? regular : null;
  // Variations: up to three options (variationManager, e.g. Color / Size) and one row per
  // combination (variationMatrix) with its own price and photo. Hidden rows are left out.
  const options = (Array.isArray(data.variationManager) ? data.variationManager : [])
    .map((o) => (o && typeof o === 'object' && typeof (o as { title?: unknown }).title === 'string' ? String((o as { title: string }).title).trim() : ''))
    .filter(Boolean)
    .slice(0, 3);
  const rows = (Array.isArray(data.variationMatrix) ? data.variationMatrix : []) as Record<string, unknown>[];
  if (options.length && rows.length) {
    [p.colorLabel, p.sizeLabel, p.option3Label] = [options[0] ?? null, options[1] ?? null, options[2] ?? null];
    p.variants = rows
      .filter((r) => r && r.visibility !== false)
      .map((r) => {
        const picked = (Array.isArray(r.variationObj) ? r.variationObj : []) as { title?: unknown; val?: unknown }[];
        const val = (i: number) => String(picked.find((x) => x.title === options[i])?.val ?? (options.length === 1 && i === 0 ? r.title ?? '' : '')).trim();
        return { color: val(0), size: val(1), option3: val(2), price: priceOf(money(r.price), money(r.discountprice)), image: photo(r.image) };
      });
  }
  // The long description, else the short one.
  const dkey = '"initialDescription":{"data":';
  const d = flight.indexOf(dkey);
  const desc = d >= 0 ? (objectAt(flight, d + dkey.length) as Record<string, unknown> | null) : null;
  const pick = (v: unknown) => (typeof v === 'string' ? (v.startsWith('$') ? flightText(flight, v) ?? '' : v) : '');
  const long = pick(desc?.desc);
  p.inlineImages = [];
  p.description = htmlToDescription(long || pick(desc?.shortDesc), base, p.inlineImages);
  p.taka = true; // StoreX is a Bangladeshi platform: its prices are Taka.
  return p;
}

/** The element that opens at `at` (a "<div"), with everything inside it. */
function divAt(html: string, at: number): string {
  const tag = /<\/?div\b[^>]*>/gi;
  tag.lastIndex = at;
  let depth = 0;
  for (let m = tag.exec(html); m; m = tag.exec(html)) {
    depth += m[0][1] === '/' ? -1 : 1;
    if (depth === 0) return html.slice(at, m.index + m[0].length);
  }
  return html.slice(at);
}

/** One attribute of an HTML tag. */
const attr = (tag: string, name: 'src' | 'alt') => (name === 'src' ? /\bsrc\s*=\s*["']([^"']*)["']/i : /\balt\s*=\s*["']([^"']*)["']/i).exec(tag)?.[1] ?? null;

/**
 * A StoreX product page as the browser shows it (sent by the "Send to my shop"
 * bookmark). Some StoreX shops no longer put the product in the page source:
 * it is drawn later in the browser, so only the drawn page has it. Read from its
 * parts: the photo gallery, the details beside it (name, PRICE, "Select Your …"
 * choices) and the description tab.
 */
function fromStorexPage(html: string, base: string): ImportedProduct | null {
  const right = html.indexOf('stx-product-details__right-wrapper');
  if (right < 0) return null;
  const details = html.slice(right, right + 200_000);
  const title = /<h[12]\b[^>]*>([\s\S]*?)<\/h[12]>/i.exec(details)?.[1];
  const p = empty(title ? plainText(title) : meta(html, 'og:title') ?? '');
  // The gallery sits before the details; its pictures, each once.
  const gallery = html.slice(Math.max(0, html.indexOf('stx-image-gallery')), right);
  p.images = unique((gallery.match(/<img\b[^>]*>/gi) ?? []).map((t) => absolute(attr(t, 'src'), base)).filter((u): u is string => !!u));
  // PRICE: <span>৳799</span> <del>৳ 1250</del>
  const price = /PRICE:\s*<\/strong>\s*<span\b[^>]*>([^<]*)<\/span>\s*(?:<del\b[^>]*>([^<]*)<\/del>)?/i.exec(details);
  if (price) {
    p.taka = /৳|tk|bdt/i.test(price[0]);
    const sale = money(price[1]);
    const regular = money(price[2]);
    p.price = sale ?? regular;
    p.compareAt = sale && regular && regular > sale ? regular : null;
  }
  // "Select Your Color:" then one button per choice (a picture's alt text, or the button's text).
  const end = details.search(/STATUS:|QUANTITY/i);
  const choices = (end > 0 ? details.slice(0, end) : details).split(/<span\b[^>]*>\s*Select Your\s+([^<:]{1,30}?)\s*:?\s*<\/span>/i);
  const options: { label: string; values: { name: string; image: string | null }[] }[] = [];
  for (let i = 1; i + 1 < choices.length && options.length < 3; i += 2) {
    const values = [...choices[i + 1]!.matchAll(/<button\b[^>]*>([\s\S]*?)<\/button>/gi)].map((b) => {
      const img = /<img\b[^>]*>/i.exec(b[1]!)?.[0];
      return { name: (img ? decode(attr(img, 'alt') ?? '') : plainText(b[1]!)).trim(), image: img ? absolute(attr(img, 'src'), base) : null };
    }).filter((v) => v.name);
    if (values.length) options.push({ label: choices[i]!.trim(), values });
  }
  if (options.length) {
    [p.colorLabel, p.sizeLabel, p.option3Label] = [options[0]?.label ?? null, options[1]?.label ?? null, options[2]?.label ?? null];
    const pick = (o: number) => options[o]?.values ?? [{ name: '', image: null }];
    for (const a of pick(0)) for (const b of pick(1)) for (const c of pick(2)) {
      p.variants.push({ color: a.name, size: b.name, option3: c.name, price: null, image: a.image });
    }
  }
  // A short one (a few lines beside the price) and the long one in the description tab: the longer wins.
  const parts = [...html.matchAll(/<div\b[^>]*class=["'](?:[^"']*\s)?product-description(?:\s[^"']*)?["']/gi)].map((m) => divAt(html, m.index));
  const long = parts.sort((x, y) => y.length - x.length)[0];
  p.inlineImages = [];
  if (long) p.description = htmlToDescription(long, base, p.inlineImages);
  return p;
}

/** Marketplace pages built on variation groups (China Source and similar). */
function fromVariationData(html: string, base: string): ImportedProduct | null {
  for (const block of scripts(html, /__NEXT_DATA__/i)) {
    for (const o of walk(block)) {
      const groups = o.variation_groups;
      if (typeof o.title !== 'string' || !Array.isArray(groups)) continue;
      const keys = (groups as { key?: unknown }[]).map((g) => String(g.key ?? '')).filter(Boolean).slice(0, 3);
      const items = Array.isArray(o.variation_items) ? (o.variation_items as { variant?: Record<string, unknown>; regular_price?: unknown; sale_price?: unknown; image?: unknown }[]) : [];
      const groupImage = new Map<string, unknown>();
      for (const g of groups as { options?: { name?: unknown; image?: unknown }[] }[]) for (const op of g.options ?? []) if (op.image) groupImage.set(String(op.name), op.image);
      const at = (i: { variant?: Record<string, unknown> }, n: number) => (keys[n] ? String(i.variant?.[keys[n]!] ?? '') : '');
      const p = empty(o.title);
      p.description = typeof o.description === 'string' ? plainText(o.description) : '';
      const specs = o.specifications && typeof o.specifications === 'object' ? Object.entries(o.specifications as Record<string, unknown>).map(([k, v]) => `- ${k}: ${String(v)}`).join('\n') : '';
      if (!p.description && specs) p.description = specs;
      p.price = money(o.sale_price) ?? money(o.regular_price);
      [p.colorLabel, p.sizeLabel, p.option3Label] = [keys[0] ?? null, keys[1] ?? null, keys[2] ?? null];
      p.images = (Array.isArray(o.images) ? o.images : []).map((u) => absolute(u, base)).filter((u): u is string => !!u);
      p.variants = items.map((i) => ({
        color: at(i, 0), size: at(i, 1), option3: at(i, 2),
        price: money(i.sale_price) ?? money(i.regular_price),
        image: absolute(groupImage.get(at(i, 0)) ?? i.image, base),
      }));
      return p;
    }
  }
  return null;
}

/** The schema.org Product block most shops publish for Google. */
function fromJsonLd(html: string, base: string, onlyTaka: (currency: unknown) => boolean): ImportedProduct | null {
  for (const block of scripts(html, /application\/ld\+json/i)) {
    for (const o of walk(block)) {
      const type = o['@type'];
      if (!(type === 'Product' || (Array.isArray(type) && type.includes('Product'))) || typeof o.name !== 'string') continue;
      const p = empty(decode(o.name));
      p.description = typeof o.description === 'string' ? plainText(o.description) : '';
      const imgs = Array.isArray(o.image) ? o.image : [o.image];
      p.images = imgs.map((i) => absolute(typeof i === 'object' && i ? (i as { url?: unknown }).url : i, base)).filter((u): u is string => !!u);
      const offers = Array.isArray(o.offers) ? o.offers[0] : o.offers;
      const offer = (offers ?? {}) as { price?: unknown; lowPrice?: unknown; priceCurrency?: unknown };
      if (onlyTaka(offer.priceCurrency)) p.price = money(offer.price) ?? money(offer.lowPrice);
      return p;
    }
  }
  return null;
}

/** A Shopify product (the answer of /products/<name>.json). */
export function fromShopify(body: unknown, base: string, onlyTaka: (currency: unknown) => boolean, currency: unknown): ImportedProduct | null {
  const prod = (body as { product?: Record<string, unknown> } | null)?.product;
  if (!prod || typeof prod.title !== 'string') return null;
  const p = empty(prod.title);
  p.inlineImages = [];
  p.description = typeof prod.body_html === 'string' ? htmlToDescription(prod.body_html, base, p.inlineImages) : '';
  const images = (Array.isArray(prod.images) ? prod.images : []) as { id?: unknown; src?: unknown }[];
  p.images = images.map((i) => absolute(i.src, base)).filter((u): u is string => !!u);
  const opts = (Array.isArray(prod.options) ? prod.options : []) as { name?: unknown }[];
  const named = opts.map((o) => String(o.name ?? '')).filter((n) => n && n !== 'Title');
  [p.colorLabel, p.sizeLabel, p.option3Label] = [named[0] ?? null, named[1] ?? null, named[2] ?? null];
  const taka = onlyTaka(currency);
  const vs = (Array.isArray(prod.variants) ? prod.variants : []) as Record<string, unknown>[];
  p.price = taka ? money(vs[0]?.price) : null;
  if (named.length) {
    p.variants = vs.map((v) => ({
      color: String(v.option1 ?? ''), size: String(v.option2 ?? ''), option3: String(v.option3 ?? ''),
      price: taka ? money(v.price) : null,
      image: absolute(images.find((i) => i.id === v.image_id)?.src, base),
    }));
  }
  return p;
}

/** Pulls everything it can from the page. null when the page does not describe a product. */
const COLOUR = /colou?r|shade|রং|রঙ/i;

/**
 * Colour always goes in the first slot (the one shown on top with photos on
 * the product page), whatever order the other site lists its options in:
 * a page with Size first and Color second becomes Color, then Size.
 */
export function colourFirst(p: ImportedProduct): void {
  if (!p.colorLabel || COLOUR.test(p.colorLabel)) return;
  const slot = p.sizeLabel && COLOUR.test(p.sizeLabel) ? 'size' : p.option3Label && COLOUR.test(p.option3Label) ? 'option3' : null;
  if (!slot) return;
  if (slot === 'size') [p.colorLabel, p.sizeLabel] = [p.sizeLabel, p.colorLabel];
  else [p.colorLabel, p.option3Label] = [p.option3Label, p.colorLabel];
  p.variants = p.variants.map((v) => ({ ...v, color: v[slot], [slot]: v.color }));
}

export function parseProductPage(html: string, url: string, shopify?: unknown): ImportedProduct | null {
  const host = (() => { try { return new URL(url).hostname; } catch { return ''; } })();
  const currency = meta(html, 'product:price:currency', 'og:price:currency');
  // Without a stated currency, only a Bangladeshi site is taken to mean Taka.
  const onlyTaka = (c: unknown) => (typeof c === 'string' && c ? /^(BDT|TK|৳)$/i.test(c) : host.endsWith('.bd'));

  const p = fromVariationData(html, url) ?? fromStorex(html, url) ?? fromStorexPage(html, url) ?? fromShopify(shopify, url, onlyTaka, currency) ?? fromJsonLd(html, url, onlyTaka) ?? empty(meta(html, 'og:title', 'twitter:title') ?? '');
  if (!p.name.trim()) return null;

  p.name = p.name.replace(/\s+/g, ' ').trim().slice(0, 160);
  p.description = (p.description || plainText(meta(html, 'og:description', 'description') ?? '')).slice(0, 10_000);
  if (p.price === null && onlyTaka(currency)) p.price = money(meta(html, 'product:price:amount', 'og:price:amount'));
  // A crossed-out regular price only in Taka and only above the price.
  if (p.compareAt != null && (!(p.taka || onlyTaka(currency)) || p.price === null || p.compareAt <= p.price)) p.compareAt = null;
  const og = absolute(meta(html, 'og:image', 'og:image:secure_url', 'twitter:image'), url);
  p.images = unique([...p.images, ...p.variants.map((v) => v.image).filter((u): u is string => !!u), ...(og ? [og] : [])]).slice(0, MAX_IMAGES);

  colourFirst(p);

  // Fit the shop's limits; the same combination twice would be refused.
  const seen = new Set<string>();
  p.variants = p.variants
    .map((v) => ({ ...v, color: v.color.trim().slice(0, 30), size: v.size.trim().slice(0, 20), option3: v.option3.trim().slice(0, 30) }))
    .filter((v) => {
      const k = `${v.color}|${v.size}|${v.option3}`.toLowerCase();
      if (seen.has(k) || k === '||') return false;
      seen.add(k);
      return true;
    })
    .slice(0, MAX_VARIANTS);
  p.colorLabel = p.colorLabel?.slice(0, 20) || null;
  p.sizeLabel = p.sizeLabel?.slice(0, 20) || null;
  p.option3Label = p.option3Label?.slice(0, 20) || null;
  return p;
}
