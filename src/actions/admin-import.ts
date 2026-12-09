'use server';

import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requirePermission } from '@/lib/auth';
import { mapDbError } from '@/lib/db-errors';
import { IMAGE_BUCKET, imageUrl } from '@/lib/env';
import { BlockedError, ImportError, imageType, safeFetch } from '@/lib/import/fetch';
import { parseProductPage } from '@/lib/import/parse';
import { compressPhoto } from '@/lib/import/compress';
import { slugify } from '@/lib/slug';
import type { ActionState } from '@/lib/types';

// Some shops write the description pictures into the page itself, so pages can be big.
const MAX_PAGE = 80 * 1024 * 1024;
// A photo may be big when it arrives: it is made smaller (compressPhoto) before it is stored.
const MAX_PHOTO = 25 * 1024 * 1024;
// Under the 1 MB limit on what a server action accepts.
const MAX_PASTE = 900_000;
// The page as the browser drew it (the bookmark, with its pictures made smaller): under Vercel's 4.5 MB request limit.
const MAX_SHOWN = 4_000_000;
// Pictures inside a description copied to the shop's own storage.
const MAX_DESC_PHOTOS = 20;

/**
 * Creates a Draft product from a link: name, description, photos, variations and
 * (in Taka) price, whatever the page offers. It stays hidden until staff check it,
 * so a supplier's price or text can never reach customers by accident.
 */
export async function importProduct(link: string, pastedSource?: string, shownPage?: string): Promise<ActionState> {
  const { supabase } = await requirePermission('catalog');
  const parsedLink = z.url().max(2000).safeParse(link.trim());
  if (!parsedLink.success) return { ok: false, message: 'Paste the full link of a product page.' };

  try {
    if (pastedSource && pastedSource.length > MAX_PASTE) return { ok: false, message: 'That page source is too long to paste here. Add this product by hand.', values: { blocked: '1' } };
    // Pasted source: the page as staff see it in their own browser.
    // The bookmark sends the page as drawn even when its source was too big to send:
    // then that drawn page is all there is (no fetch, the site may refuse our server).
    const page = pastedSource || shownPage ? { url: parsedLink.data } : await safeFetch(parsedLink.data, { accept: 'text/html,application/xhtml+xml', maxBytes: MAX_PAGE });
    const html = pastedSource ?? ('bytes' in page ? (page as { bytes: Buffer }).bytes.toString('utf8') : '');

    let shopify: unknown;
    const handle = /^(.*\/products\/[^/?#.]+)/.exec(page.url)?.[1];
    if (handle && /shopify/i.test(html)) {
      const json = await safeFetch(`${handle}.json`, { accept: 'application/json', maxBytes: MAX_PAGE }).catch(() => null);
      if (json) {
        try {
          shopify = JSON.parse(json.bytes.toString('utf8'));
        } catch { /* fall back to the page itself */ }
      }
    }

    // Some sites draw the product in the browser after the page loads: the bookmark also sends
    // the page as drawn. Whichever of the two holds more of the product is used.
    const fromSource = parseProductPage(html, page.url, shopify);
    const fromShown = shownPage && shownPage.length <= MAX_SHOWN ? parseProductPage(shownPage, page.url) : null;
    const worth = (x: typeof fromSource) => (x ? x.images.length + 2 * x.variants.length + (x.description.length > 80 ? 3 : 0) + (x.price ? 1 : 0) : -1);
    const usedShown = worth(fromShown) > worth(fromSource);
    const p = usedShown ? fromShown : fromSource;
    if (!p) return { ok: false, message: pastedSource ? 'No product was found in what you pasted. Copy the whole page source, or add it by hand.' : 'No product was found on that page. Add it by hand.', values: pastedSource ? { blocked: '1' } : undefined };

    const id = randomUUID();
    // Pictures inside the description are copied to the shop's storage, so the
    // description never depends on the other site; a picture that fails is left out.
    let description = p.description;
    let descPhotos = 0;
    const links = [...new Set([...description.matchAll(/^!\[[^\]]*\]\(((?:https?:\/\/|inline:)[^\s)]+)\)$/gm)].map((m) => m[1]!))].slice(0, MAX_DESC_PHOTOS);
    for (const link of links) {
      let local: string | null = null;
      try {
        // inline:N = a picture written into the page (base64); anything else is downloaded.
        const n = /^inline:(\d+)$/.exec(link)?.[1];
        const data = n !== undefined ? p.inlineImages?.[Number(n)] : undefined;
        if (n !== undefined && (!data || data.length > MAX_PHOTO * 1.4)) throw new Error('missing or too large');
        const bytes = data ? Buffer.from(data.slice(data.indexOf(',') + 1), 'base64') : (await safeFetch(link, { accept: 'image/*', maxBytes: MAX_PHOTO, referer: page.url })).bytes;
        const kind = imageType(bytes);
        if (kind) {
          const img = await compressPhoto(bytes, kind);
          const path = `products/${id}/desc-${randomUUID()}.${img.ext}`;
          const up = await supabase.storage.from(IMAGE_BUCKET).upload(path, img.bytes, { contentType: img.type, cacheControl: '31536000', upsert: false });
          if (!up.error) local = imageUrl(path);
        }
      } catch { /* blocked or broken picture */ }
      description = description.split('\n').map((l) => (l.endsWith(`(${link})`) && l.startsWith('![') ? (local ? l.replace(`(${link})`, `(${local})`) : '') : l)).join('\n');
      if (local) descPhotos++;
    }
    // Any picture beyond the limit is left out too.
    description = description.split('\n').filter((l) => !/^!\[[^\]]*\]\((https?:\/\/|inline:)/.test(l) || /\/storage\/v1\/object\/public\//.test(l)).join('\n').replace(/\n{3,}/g, '\n\n').trim();
    const slug = `${slugify(p.name).slice(0, 70) || 'product'}-${id.slice(0, 6)}`;
    const { error } = await supabase.from('products').insert({
      id, name: p.name, slug, description: description || null, base_price: p.price ?? 0, compare_at_price: p.compareAt ?? null, status: 'draft', is_featured: false,
      color_label: p.colorLabel ?? 'Color', size_label: p.sizeLabel ?? 'Size', option3_label: p.option3Label,
    });
    if (error) {
      console.error('[admin] import product', error);
      return { ok: false, message: mapDbError(error).message };
    }

    // Photos go in one at a time; a photo that fails is skipped, never the product.
    const stored = new Map<string, string>();
    let sort = 0;
    for (const src of p.images) {
      try {
        const got = await safeFetch(src, { accept: 'image/*', maxBytes: MAX_PHOTO, referer: page.url });
        const kind = imageType(got.bytes);
        if (!kind) continue;
        const img = await compressPhoto(got.bytes, kind);
        const path = `products/${id}/${randomUUID()}.${img.ext}`;
        const up = await supabase.storage.from(IMAGE_BUCKET).upload(path, img.bytes, { contentType: img.type, cacheControl: '31536000', upsert: false });
        if (up.error) continue;
        const row = await supabase.from('product_images').insert({ product_id: id, storage_path: path, alt: p.name.slice(0, 200), sort_order: sort });
        if (row.error) continue;
        stored.set(src, path);
        sort++;
      } catch { /* blocked or broken photo: skip it */ }
    }

    const rows = p.variants.length
      ? p.variants.map((v) => ({ product_id: id, color: v.color, size: v.size, option3: v.option3, price: v.price, stock: 0, image_path: v.image ? stored.get(v.image) ?? null : null }))
      : [{ product_id: id, stock: 0 }];
    const { error: varError } = await supabase.from('product_variants').insert(rows);
    if (varError) console.error('[admin] import variants', varError);

    revalidatePath('/admin/products');
    const notes = [
      `${stored.size} of ${p.images.length} photos`,
      `${varError ? 0 : p.variants.length} variations`,
      descPhotos ? `${descPhotos} pictures in the description` : null,
      p.price === null ? 'price not in Taka: set it yourself' : null,
    ].filter(Boolean).join(' · ');
    // A StoreX page that left the product out (it does this for links with a long dash "–" or a "+"):
    // say so plainly instead of a quiet half import.
    const partial = !usedShown && /\\?"initialProduct\\?":null/.test(html)
      ? ' This page did not include the full product (only the name, one photo and the price) — its link has a special character such as “–” or “+”. Change the link on that site to use only letters, numbers and a normal “-”, then import again, or add the rest by hand.'
      : !usedShown && !pastedSource && /storex/i.test(html) && p.images.length <= 1 && !p.variants.length
        // A StoreX shop that draws the product only in the browser: the link gave just the basics.
        ? ' Only part of this product reached us (name, price, one photo). For every photo, colour and the description: open the product page and press the “Send to my shop” button (see Import).'
        : '';
    return { ok: true, message: `Imported as Draft. ${notes}.${partial}`, values: { productId: id } };
  } catch (e) {
    if (e instanceof BlockedError) return { ok: false, message: e.message, values: { blocked: '1' } };
    if (e instanceof ImportError) return { ok: false, message: e.message };
    console.error('[admin] import', e);
    return { ok: false, message: 'Could not read that page. Add this product by hand.' };
  }
}
