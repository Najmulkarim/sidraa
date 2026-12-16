'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { MAX_QTY } from '@/lib/cart';
import { trackPixel } from '@/lib/facebook/pixel';
import { formatTaka } from '@/lib/format';
import { canPick, exists, findVariant, initialSelection, optionGroups, type OptionKey, type OptionLabels, type PickVariant, type Selection } from '@/lib/variations';
import { Icon } from '../icons';
import { useCart } from './CartProvider';
import { ProductImage } from './ProductImage';
import { useVariantImage } from './VariantImage';
import type { ProductDesign } from '@/lib/product-designs';
import { whatsappLink } from '@/lib/whatsapp';

export type PickerVariant = PickVariant;

/**
 * The product page's right-hand side, Amazon style: title and price, the
 * colour / size / third-option pickers and the details on the left, a buy
 * box (stock, quantity, Add to cart, Buy now, share) on the
 * right. On phones it stacks: pickers, buy box, then details. Each option
 * type is its own row; a colour with a photo shows as a photo swatch and
 * switches the gallery. Stock labels are a convenience; place_order()
 * re-checks stock under a row lock.
 */
export function AddToCart({
  productId,
  productName,
  productSlug,
  imagePath,
  compareAt,
  variants,
  labels,
  imageOrder = [],
  keepOrder = false,
  header,
  details,
  delivery,
  shopPhone = null,
  returnDays,
  shareUrl,
  preorderDays = null,
  design = 'classic',
}: {
  productId: string;
  productName: string;
  productSlug: string;
  imagePath: string | null;
  compareAt: number | null;
  variants: PickerVariant[];
  labels: OptionLabels;
  imageOrder?: string[];
  /** The admin arranged the variations by hand: options stay in that order. */
  keepOrder?: boolean;
  /** Category, title and the like, shown above the price. */
  header?: ReactNode;
  /** "About this item", product details table, description. */
  details?: ReactNode;
  /** Delivery line(s) for the buy box. */
  delivery?: ReactNode;
  shopPhone?: string | null;
  returnDays: number;
  shareUrl: string;
  /** Set when the product takes pre-orders: out-of-stock options stay buyable, delivered in this many days. */
  preorderDays?: number | null;
  /** Product page design (src/lib/product-designs.ts); the logic is the same for all. */
  design?: ProductDesign;
}) {
  const { dispatch } = useCart();
  const router = useRouter();
  const { setImage } = useVariantImage();
  const groups = useMemo(() => optionGroups(variants, labels, imageOrder, keepOrder), [variants, labels, imageOrder, keepOrder]);
  const [sel, setSel] = useState<Selection>(() => initialSelection(variants, groups));
  const [qty, setQty] = useState(1);
  const [added, setAdded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The option the shopper tried to buy without choosing: its row turns red until picked.
  const [need, setNeed] = useState<OptionKey | null>(null);
  // Phones: once the buttons scroll off the top, a buy bar takes the bottom of the screen.
  const top = useRef<HTMLDivElement>(null);
  const buttons = useRef<HTMLDivElement>(null);
  const [barVisible, setBarVisible] = useState(false);
  const [toast, setToast] = useState(0);

  // A scroll check rather than an IntersectionObserver: a fast fling or a
  // jump can carry the buttons past the screen without ever intersecting.
  useEffect(() => {
    let frame = 0;
    const check = () => {
      frame = 0;
      const el = buttons.current;
      if (el) setBarVisible(el.getBoundingClientRect().bottom < 0);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(check);
    };
    check();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(frame);
    };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(0), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  const selected = groups.length === 0 ? (variants[0] ?? null) : findVariant(variants, groups, sel);
  const preorder = preorderDays !== null;
  const buyable = (v: PickerVariant) => v.stock > 0 || preorder;
  const allSoldOut = !variants.some(buyable);
  const preorderNow = preorder && !!selected && selected.stock <= 0;
  const prices = variants.filter((v) => canPickAll(v, sel)).map((v) => v.price);
  const shownPrice = selected?.price ?? (prices.length ? Math.min(...prices) : Math.min(...variants.map((v) => v.price)));
  const maxQty = preorderNow ? MAX_QTY : Math.max(1, Math.min(MAX_QTY, selected?.stock ?? MAX_QTY));

  // Facebook Pixel (no-op without a Pixel ID). Content id = product id, as in the catalog feed.
  useEffect(() => {
    trackPixel('ViewContent', { content_ids: [productId], content_type: 'product', content_name: productName, value: Math.min(...variants.map((v) => v.price)) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [productId]);

  // The chosen colour's photo goes to the gallery.
  const colorImage = sel.color ? groups.find((g) => g.key === 'color')?.values.find((v) => v.value === sel.color)?.image ?? null : null;
  useEffect(() => {
    setImage(selected?.image_path ?? colorImage);
  }, [selected?.image_path, colorImage, setImage]);

  // Shown when a crossed-out size (or later option) is pressed: the current choice stays as it is.
  // The first option (usually colour) can always be changed; the clashing size is then cleared.
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => {
    if (!notice) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setNotice(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [notice]);

  function explain(key: OptionKey, value: string) {
    const label = groups.find((g) => g.key === key)?.label ?? '';
    const chosen = groups.filter((g) => g.key !== key && sel[g.key] !== undefined).map((g) => sel[g.key]).join(' / ');
    if (!chosen) return setNotice(`${label} ${value} is sold out.`);
    const made = exists(variants, sel, key, value);
    setNotice(made ? `${chosen} in ${label.toLowerCase()} ${value} is sold out. Please choose another ${label.toLowerCase()}.` : `${chosen} does not come in ${label.toLowerCase()} ${value}. Please choose another ${label.toLowerCase()}.`);
  }

  function pick(key: OptionKey, value: string) {
    setSel((cur) => {
      const next: Selection = { ...cur, [key]: value };
      if (variants.some((v) => canPickAll(v, next))) return next;
      // That combination does not exist: keep this choice and drop the ones that clash.
      const kept: Selection = { [key]: value };
      for (const g of groups) {
        const prev = cur[g.key];
        if (g.key !== key && prev !== undefined && variants.some((v) => canPickAll(v, { ...kept, [g.key]: prev }))) kept[g.key] = prev;
      }
      return kept;
    });
    setQty(1);
    setError(null);
    setNeed(null);
    setAdded(false);
  }

  function add(goToCheckout: boolean) {
    if (!selected) {
      const missing = groups.find((g) => sel[g.key] === undefined);
      setError(`Choose a ${missing ? missing.label.toLowerCase() : 'option'} first.`);
      setNeed(missing?.key ?? null);
      if (missing) document.getElementById(`pick-${missing.key}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    if (!buyable(selected)) {
      setError('This option is sold out.');
      return;
    }
    const label = [selected.color, selected.size, selected.option3].filter(Boolean).join(' / ');
    dispatch({
      type: 'add',
      line: { variantId: selected.id, quantity: qty, productName, productSlug, variantLabel: label, imagePath: selected.image_path ?? imagePath },
    });
    setError(null);
    trackPixel('AddToCart', { content_ids: [productId], content_type: 'product', content_name: productName, value: selected.price * qty, contents: [{ id: productId, quantity: qty, item_price: selected.price }] });
    if (goToCheckout) router.push('/checkout');
    else {
      setAdded(true);
      setToast((n) => n + 1);
    }
  }

  /** From the buy bar: an unpicked option is up the page, so take the shopper there. */
  function addFromBar(goToCheckout: boolean) {
    if (selected && !buyable(selected)) top.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    add(goToCheckout);
  }

  const chosen = selected ? [selected.color, selected.size, selected.option3].filter(Boolean).join(' / ') : 'Choose your options';
  const onSale = compareAt !== null && compareAt > shownPrice;
  const percentOff = onSale ? Math.round((1 - shownPrice / compareAt!) * 100) : 0;
  const [shared, setShared] = useState(false);

  async function share() {
    try {
      // typeof check: older desktop browsers have no share sheet.
      if (typeof navigator.share === 'function') await navigator.share({ title: productName, url: shareUrl });
      else {
        await navigator.clipboard.writeText(shareUrl);
        setShared(true);
        setTimeout(() => setShared(false), 1800);
      }
    } catch {
      // Share sheet closed, or clipboard blocked: nothing to do.
    }
  }

  // Each option type is its own row; a colour with a photo is a photo swatch.
  const shape = design === 'boutique' ? 'rounded-full' : design === 'editorial' ? 'rounded-none' : 'rounded-xl';
  const pickers = (
    <>
      {groups.map((g) => (
        <fieldset key={g.key} id={`pick-${g.key}`} className={`scroll-mt-28 rounded-xl transition ${need === g.key ? 'bg-bad/5 p-3 ring-2 ring-bad/60' : ''}`}>
          {/* float keeps the legend inside the box instead of on its top edge */}
          <legend className="label float-left mb-2.5 w-full">
            {g.label}
            {sel[g.key] ? <span className="font-normal text-muted">: {sel[g.key]}</span> : <span className={`font-normal ${need === g.key ? 'font-semibold text-bad' : 'text-muted'}`}>: Please choose one</span>}
          </legend>
          <div className="clear-left flex flex-wrap gap-2" role="radiogroup" aria-label={g.label}>
            {g.values.map((o) => {
              const active = sel[g.key] === o.value;
              const anyStock = variants.some((v) => v[g.key] === o.value && buyable(v));
              // A pre-order takes every option, stock or not.
              const available = preorder || canPick(variants, sel, g.key, o.value);
              // Crossed out: sold out, or not made in the other choices picked (this colour has no such size).
              const struck = !anyStock || !exists(variants, sel, g.key, o.value) || !available;
              const base = `${shape} border-[1.5px] text-sm font-semibold transition ${active ? 'border-brand ring-2 ring-brand/25' : 'border-line hover:border-ink'} ${!anyStock ? 'cursor-not-allowed opacity-50' : ''}`;
              return o.image ? (
                <button key={o.value} type="button" role="radio" aria-checked={active} aria-label={`${o.value}${struck ? ' (not available)' : ''}`} title={o.value} disabled={!anyStock} onClick={() => (struck && !active && g.key !== groups[0]?.key ? explain(g.key, o.value) : pick(g.key, o.value))} className={`${base} w-[4.5rem] overflow-hidden bg-card p-1 text-center`}>
                  <span className="relative block aspect-square overflow-hidden rounded-lg bg-tint"><ProductImage path={o.image} alt="" sizes="72px" /></span>
                  <span className={`mt-1 block truncate text-[12px] ${struck ? 'text-muted line-through' : ''}`}>{o.value}</span>
                </button>
              ) : (
                <button key={o.value} type="button" role="radio" aria-checked={active} aria-label={`${o.value}${struck ? ' (not available)' : ''}`} disabled={!anyStock} onClick={() => (struck && !active && g.key !== groups[0]?.key ? explain(g.key, o.value) : pick(g.key, o.value))} className={`${base} relative min-h-11 min-w-14 overflow-hidden px-4 ${active ? 'bg-brand text-white' : 'bg-card'} ${struck && !active ? 'text-muted line-through' : ''}`}>
                  {o.value}
                  {struck && !active && <span aria-hidden="true" className="pointer-events-none absolute left-1/2 top-1/2 h-px w-[140%] -translate-x-1/2 -translate-y-1/2 -rotate-[20deg] bg-muted/70" />}
                </button>
              );
            })}
          </div>
        </fieldset>
      ))}
    </>
  );

  const noticeEl = notice && createPortal(
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-5" role="alertdialog" aria-modal="true" aria-labelledby="option-notice" onClick={() => setNotice(null)}>
          <div className="w-full max-w-xs space-y-4 rounded-2xl bg-white p-6 text-center shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-tint text-brand"><Icon name="ban" size={22} /></span>
            <p id="option-notice" className="text-[15px] font-semibold leading-snug text-ink">{notice}</p>
            <button type="button" autoFocus onClick={() => setNotice(null)} className="btn btn-primary w-full">OK</button>
          </div>
        </div>,
        document.body,
      );

  const phoneBits = (
    <>
      {/* Phone-only: toast + buy bar fixed to the bottom of the screen. */}
      {toast > 0 && (
        <div key={toast} className="fixed inset-x-4 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-30 flex animate-[sheet-up_0.35s_cubic-bezier(0.2,0.8,0.2,1)] items-center gap-3 rounded-2xl bg-night px-4 py-3 text-sm text-white shadow-2xl md:hidden" aria-hidden="true">
          <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-ok"><Icon name="check" size={16} /></span>
          <span className="flex-1">Added to your cart</span>
          <Link href="/cart" className="font-semibold text-accent">View cart</Link>
        </div>
      )}
      {!allSoldOut && (
        <div
          className={`fixed inset-x-0 bottom-0 z-20 border-t border-line bg-paper/95 px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 shadow-[0_-10px_30px_-18px_var(--plum)] backdrop-blur transition-transform duration-300 md:hidden ${barVisible ? '' : 'pointer-events-none translate-y-[115%]'}`}
          aria-hidden={!barVisible}
        >
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-[17px] font-semibold leading-tight">{formatTaka(shownPrice)}</p>
              <p className="truncate text-[12px] text-muted">{chosen}</p>
            </div>
            <button type="button" tabIndex={barVisible ? 0 : -1} className="btn btn-outline btn-sm h-11 px-3" onClick={() => addFromBar(false)} aria-label="Add to cart">
              <Icon name="bag" size={18} />
            </button>
            <button type="button" tabIndex={barVisible ? 0 : -1} className="btn btn-primary h-11 px-5" onClick={() => addFromBar(true)}>
              Buy now
            </button>
          </div>
        </div>
      )}
    </>
  );

  if (design !== 'classic') {
    const stockLine = selected ? (
      preorderNow ? (
        <span className="inline-flex items-center gap-1.5 font-semibold text-brand"><Icon name="clock" size={15} /> Pre-order · delivery in {preorderDays} day{preorderDays === 1 ? '' : 's'}</span>
      ) : (
        <span className={`font-semibold ${selected.stock <= 0 ? 'text-bad' : selected.stock <= 3 ? 'text-warn' : 'text-ok'}`}>{selected.stock <= 0 ? 'Sold out' : selected.stock <= 3 ? `Only ${selected.stock} left` : 'In stock'}</span>
      )
    ) : (
      <span className="text-muted">{allSoldOut ? 'Sold out' : 'Please select a variation'}</span>
    );
    const square = design === 'editorial' || design === 'simple';
    const qtyBox = (
      <div className={`flex h-12 shrink-0 items-center border border-line bg-card ${square ? 'rounded-md' : 'rounded-full'}`}>
        <button type="button" className="h-full w-11 text-lg" onClick={() => setQty((q) => Math.max(1, q - 1))} aria-label="Decrease quantity">−</button>
        <span className="w-8 text-center font-semibold" aria-live="polite">{qty}</span>
        <button type="button" className="h-full w-11 text-lg" onClick={() => setQty((q) => Math.min(maxQty, q + 1))} aria-label="Increase quantity">+</button>
      </div>
    );
    const addLabel = allSoldOut ? 'Sold out' : preorderNow ? 'Pre-order now' : 'Add to cart';
    const buyLabel = preorderNow ? 'Pre-order & checkout' : 'Buy now';
    const addedMsg = added && (
      <p className="rounded-xl bg-ok/10 px-3 py-2.5 text-sm text-ok" role="status">
        Added to your cart. <Link href="/cart" className="font-semibold underline">View cart</Link>
      </p>
    );
    const errorMsg = error && <p className="error" role="alert">{error}</p>;
    const sku = selected?.sku && <p className="text-[13px] text-muted">SKU: <span className="font-mono font-semibold text-ink">{selected.sku}</span></p>;
    const shareBtn = (
      <button type="button" onClick={share} className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-muted hover:text-brand">
        <Icon name={shared ? 'check' : 'share'} size={15} /> {shared ? 'Link copied' : 'Share'}
      </button>
    );
    const trust: { icon: 'cash' | 'eye' | 'return' | 'truck'; text: ReactNode }[] = [
      { icon: 'cash', text: 'Cash on delivery' },
      { icon: 'eye', text: 'Check the parcel before you pay' },
      { icon: 'return', text: <>{returnDays}-day easy returns · <Link href="/info/returns" className="underline">Policy</Link></> },
      { icon: 'truck', text: 'Delivery all over Bangladesh' },
    ];
    const waText = `Hi, I want to order: ${productName}${selected ? ` (${chosen})` : ''} x${qty}\n${shareUrl}`;
    const wa = whatsappLink(shopPhone, waText);

    let body: ReactNode;
    if (design === 'simple') {
      body = (
        <>
          {header}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-y border-line py-3.5">
            <span className="text-[12px] font-bold uppercase tracking-wider text-muted">Price</span>
            <span className="text-[1.7rem] font-bold leading-none text-brand">{formatTaka(shownPrice)}</span>
            {onSale && <s className="text-lg text-muted">{formatTaka(compareAt)}</s>}
            {onSale && <span className="rounded-md bg-brand px-2 py-1 text-[12px] font-bold text-white">{formatTaka(compareAt! - shownPrice)} off</span>}
          </div>
          <div className="space-y-5">{pickers}</div>
          <p className="text-[14px]"><span className="mr-2 text-[12px] font-bold uppercase tracking-wider text-muted">Status:</span>{stockLine}</p>
          {sku}
          {delivery && <div className="rounded-xl bg-tint/60 px-4 py-3 text-[13px] leading-relaxed text-ink/80">{delivery}</div>}
          {errorMsg}
          <div ref={buttons} className="space-y-2.5">
            <div className="flex gap-2.5">
              {qtyBox}
              <button type="button" className="btn btn-primary h-12 flex-1 rounded-md" onClick={() => add(false)} disabled={allSoldOut}><Icon name="bag" size={18} /> {addLabel}</button>
            </div>
            <button type="button" className="btn btn-buy h-12 w-full rounded-md" onClick={() => add(true)} disabled={allSoldOut}>{buyLabel}</button>
          </div>
          {addedMsg}
          <ul className="grid gap-2 text-[13.5px] text-ink/85 sm:grid-cols-2">
            {trust.map((t) => <li key={t.icon} className="flex items-center gap-2"><span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-ok text-white"><Icon name="check" size={12} /></span>{t.text}</li>)}
          </ul>
          {shareBtn}
        </>
      );
    } else if (design === 'boutique') {
      body = (
        <>
          {header}
          <p className="flex flex-wrap items-baseline gap-x-3">
            <span className="text-[1.6rem] font-medium tracking-tight">{formatTaka(shownPrice)}</span>
            {onSale && <s className="text-[15px] text-muted">{formatTaka(compareAt)}</s>}
            {onSale && <span className="text-[13px] font-semibold uppercase tracking-wider text-bad">Save {percentOff}%</span>}
          </p>
          <p className="-mt-3 text-[13px] text-muted">Cash on delivery · Pay when it reaches you</p>
          <div className="space-y-5 border-t border-line pt-5">{pickers}</div>
          <p className="text-[13.5px]">{stockLine}</p>
          {sku}
          {errorMsg}
          <div ref={buttons} className="space-y-2.5">
            <div className="flex gap-2.5">
              {qtyBox}
              <button type="button" className="btn h-12 flex-1 rounded-full bg-ink text-white hover:bg-ink/85" onClick={() => add(false)} disabled={allSoldOut}>{addLabel}</button>
            </div>
            <button type="button" className="btn h-12 w-full rounded-full border-[1.5px] border-ink bg-card text-ink hover:bg-ink hover:text-white" onClick={() => add(true)} disabled={allSoldOut}>{buyLabel}</button>
          </div>
          {addedMsg}
          <div className="flex flex-wrap items-center justify-between gap-3 text-[12.5px] text-muted">
            <span className="inline-flex items-center gap-1.5"><Icon name="cash" size={15} /> Cash on delivery</span>
            <span className="inline-flex items-center gap-1.5"><Icon name="return" size={15} /> {returnDays}-day returns</span>
            {shareBtn}
          </div>
          {delivery && <div className="rounded-2xl border border-line px-4 py-3 text-[13px] leading-relaxed text-ink/80">{delivery}</div>}
        </>
      );
    } else if (design === 'deal') {
      body = (
        <>
          {header}
          <div className="relative overflow-hidden rounded-2xl bg-[color-mix(in_oklab,var(--brand)_9%,white)] p-4 ring-1 ring-brand/15">
            {onSale && <span className="absolute right-0 top-0 rounded-bl-2xl bg-bad px-3.5 py-2 text-lg font-extrabold text-white">-{percentOff}%</span>}
            <p className="text-[12px] font-bold uppercase tracking-wider text-brand">{onSale ? 'Offer price' : 'Price'}</p>
            <p className="mt-1 flex flex-wrap items-baseline gap-x-3">
              <span className="text-[2.2rem] font-extrabold leading-none text-ink">{formatTaka(shownPrice)}</span>
              {onSale && <s className="text-lg text-muted">{formatTaka(compareAt)}</s>}
            </p>
            {onSale && <p className="mt-2 inline-flex rounded-full bg-ok px-3 py-1 text-[13px] font-bold text-white">You save {formatTaka(compareAt! - shownPrice)}</p>}
            <p className="mt-2 text-[13px] text-ink/75">Cash on delivery · Pay when it reaches you</p>
          </div>
          <div className="space-y-5">{pickers}</div>
          <p className="text-[14px]">{stockLine}</p>
          {sku}
          {delivery && (
            <div className="flex gap-3 rounded-xl border border-dashed border-brand/40 px-4 py-3 text-[13px] leading-relaxed text-ink/85">
              <Icon name="truck" size={20} className="mt-0.5 shrink-0 text-brand" />
              <div className="min-w-0 flex-1">{delivery}</div>
            </div>
          )}
          {errorMsg}
          <div ref={buttons} className="space-y-2.5">
            <div className="flex gap-2.5">
              {qtyBox}
              <button type="button" className="btn btn-buy h-12 flex-1 text-[16px]" onClick={() => add(true)} disabled={allSoldOut}><Icon name="cart" size={19} /> {preorderNow ? 'Pre-order now' : 'Order now'}</button>
            </div>
            <button type="button" className="btn btn-outline h-11 w-full" onClick={() => add(false)} disabled={allSoldOut}><Icon name="bag" size={17} /> {addLabel}</button>
            {(wa || shopPhone) && (
              <div className="grid grid-cols-2 gap-2.5">
                {wa && <a href={wa} target="_blank" rel="noopener noreferrer" className="btn h-11 bg-[#25D366] text-white hover:brightness-95"><Icon name="whatsapp" size={18} /> WhatsApp order</a>}
                {shopPhone && <a href={`tel:${shopPhone}`} className={`btn h-11 bg-night text-white hover:brightness-110 ${wa ? '' : 'col-span-2'}`}><Icon name="phone" size={17} /> Call {shopPhone}</a>}
              </div>
            )}
          </div>
          {addedMsg}
          <ul className="grid grid-cols-2 gap-2.5">
            {trust.map((t) => (
              <li key={t.icon} className="flex items-center gap-2.5 rounded-xl border border-line bg-card p-3 text-[12.5px] font-medium leading-snug">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[color-mix(in_oklab,var(--brand)_12%,white)] text-brand ring-1 ring-brand/15"><Icon name={t.icon} size={18} /></span>
                <span>{t.text}</span>
              </li>
            ))}
          </ul>
          {shareBtn}
        </>
      );
    } else {
      body = (
        <>
          {header}
          <p className="flex flex-wrap items-baseline gap-x-3 text-xl">
            <span className="font-semibold">{formatTaka(shownPrice)}</span>
            {onSale && <s className="text-[15px] text-muted">{formatTaka(compareAt)}</s>}
            {onSale && <span className="text-[13px] text-bad">-{percentOff}%</span>}
          </p>
          <div className="space-y-5 border-t border-line pt-5 [&_legend]:text-[12px] [&_legend]:uppercase [&_legend]:tracking-[0.12em]">{pickers}</div>
          <p className="text-[13px]">{stockLine}</p>
          {sku}
          {errorMsg}
          <div ref={buttons} className="space-y-2">
            <div className="flex gap-2">
              {qtyBox}
              <button type="button" className="btn h-12 flex-1 rounded-md bg-ink text-[13px] uppercase tracking-[0.14em] text-white hover:bg-ink/85" onClick={() => add(false)} disabled={allSoldOut}>{addLabel}</button>
            </div>
            <button type="button" className="btn btn-buy h-12 w-full rounded-md text-[13px] uppercase tracking-[0.14em]" onClick={() => add(true)} disabled={allSoldOut}>{buyLabel}</button>
          </div>
          {addedMsg}
          {delivery && <div className="text-[13px] leading-relaxed text-ink/75">{delivery}</div>}
          <ul className="space-y-1.5 border-t border-line pt-4 text-[13px] text-ink/75">
            {trust.map((t) => <li key={t.icon} className="flex items-center gap-2"><Icon name={t.icon} size={15} className="shrink-0 text-ink/60" />{t.text}</li>)}
          </ul>
          {shareBtn}
        </>
      );
    }

    return (
      <div ref={top} className="min-w-0 scroll-mt-24 space-y-5">
        {body}
        {noticeEl}
        {details && <div className="min-w-0 pt-2">{details}</div>}
        {phoneBits}
      </div>
    );
  }

  return (
    <div ref={top} className="grid min-w-0 scroll-mt-24 grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-[minmax(0,1fr)_17.5rem] xl:items-start">
      <div className="space-y-4 xl:col-start-1 xl:row-start-1">
        {header}
        <div className="border-y border-line py-4">
          <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            {onSale && <span className="text-2xl font-light text-bad">-{percentOff}%</span>}
            <span className="text-[1.9rem] font-semibold leading-none">{formatTaka(shownPrice)}</span>
          </p>
          {onSale && (
            <p className="mt-1.5 text-[13px] text-muted">
              Regular price: <s>{formatTaka(compareAt)}</s> <span className="ml-1 font-semibold text-ok">You save {formatTaka(compareAt! - shownPrice)}</span>
            </p>
          )}
          <p className="mt-1.5 text-[13px] text-muted">Cash on delivery · Pay when it reaches you</p>
        </div>
      </div>

      <div className="space-y-5 xl:col-start-1 xl:row-start-2">
      {pickers}

      </div>

      {noticeEl}

      {/* Buy box: right column on wide screens, after the pickers on phones. */}
      <aside aria-label="Buy" className="card space-y-4 p-4 xl:sticky xl:top-24 xl:col-start-2 xl:row-span-3 xl:row-start-1">
        <p className="text-2xl font-semibold leading-none">{formatTaka(shownPrice)}</p>
        {delivery && <div className="text-[13px] leading-relaxed text-ink/80">{delivery}</div>}
        <div className="space-y-1">
          {selected ? (
            preorderNow ? (
              <p className="inline-flex items-center gap-1.5 rounded-full bg-brand px-3 py-1 text-[13px] font-bold text-white shadow-sm"><Icon name="clock" size={15} /> Pre-order · delivery in {preorderDays} day{preorderDays === 1 ? '' : 's'}</p>
            ) : (
            <p className={`text-[15px] font-semibold ${selected.stock <= 0 ? 'text-bad' : selected.stock <= 3 ? 'text-warn' : 'text-ok'}`}>
              {selected.stock <= 0 ? 'Sold out' : selected.stock <= 3 ? `Only ${selected.stock} left — order soon` : 'In stock'}
            </p>
            )
          ) : (
            <p className="text-[13px] text-muted">{allSoldOut ? 'Sold out' : 'Choose your options to see stock'}</p>
          )}
          {selected?.sku && (
            <p className="text-[13px] text-muted">
              SKU: <span className="font-mono font-semibold text-ink">{selected.sku}</span>
            </p>
          )}
        </div>

        <div className="flex items-center gap-3">
          <span className="label">Quantity</span>
          <div className="flex items-center rounded-full border border-line bg-card">
            <button type="button" className="h-10 w-10 text-lg" onClick={() => setQty((q) => Math.max(1, q - 1))} aria-label="Decrease quantity">−</button>
            <span className="w-8 text-center font-semibold" aria-live="polite">{qty}</span>
            <button type="button" className="h-10 w-10 text-lg" onClick={() => setQty((q) => Math.min(maxQty, q + 1))} aria-label="Increase quantity">+</button>
          </div>
        </div>

        {error && <p className="error" role="alert">{error}</p>}

        <div ref={buttons} className="grid gap-2.5">
          <button type="button" className="btn btn-outline w-full" onClick={() => add(false)} disabled={allSoldOut}>
            {allSoldOut ? 'Sold out' : preorderNow ? 'Pre-order now' : 'Add to cart'}
          </button>
          <button type="button" className="btn btn-primary w-full" onClick={() => add(true)} disabled={allSoldOut}>
            {preorderNow ? 'Pre-order & checkout' : 'Buy now'}
          </button>
        </div>

        {added && (
          <p className="rounded-xl bg-ok/10 px-3 py-2.5 text-sm text-ok" role="status">
            Added to your cart. <Link href="/cart" className="font-semibold underline">View cart</Link>
          </p>
        )}

        <ul className="space-y-2 border-t border-line pt-3 text-[13px] text-ink/80">
          <li className="flex items-center gap-2"><Icon name="cash" size={17} className="shrink-0 text-brand" /> Cash on delivery</li>
          <li className="flex items-center gap-2"><Icon name="eye" size={17} className="shrink-0 text-brand" /> Check the parcel before you pay</li>
          <li className="flex items-center gap-2">
            <Icon name="return" size={17} className="shrink-0 text-brand" />
            <span>{returnDays}-day easy returns · <Link href="/info/returns" className="underline">Policy</Link></span>
          </li>
          <li className="flex items-center gap-2"><Icon name="shield" size={17} className="shrink-0 text-brand" /> Secure order, no account needed</li>
        </ul>

        <button type="button" onClick={share} className="flex w-full items-center justify-center gap-2 rounded-lg border border-line py-2 text-[13px] font-semibold hover:border-brand hover:text-brand">
          <Icon name={shared ? 'check' : 'share'} size={16} /> {shared ? 'Link copied' : 'Share this product'}
        </button>
      </aside>

      {details && <div className="min-w-0 space-y-8 xl:col-start-1 xl:row-start-3">{details}</div>}

      {phoneBits}
    </div>
  );
}

function canPickAll(v: PickVariant, sel: Selection) {
  return (['color', 'size', 'option3'] as const).every((k) => sel[k] === undefined || v[k] === sel[k]);
}
