'use client';

import { useState, useTransition, type ReactNode } from 'react';
import { saveProductDesign } from '@/actions/admin-storefront';
import { PRODUCT_DESIGN_INFO, PRODUCT_DESIGNS, type ProductDesign } from '@/lib/product-designs';
import { Icon } from '../icons';
import { ProductImage } from '../shop/ProductImage';
import { notify } from './Toaster';

/**
 * Admin → Homepage → Product page: the live design large on top, the other
 * four as smaller cards below. Each drawing is made with the website's own
 * product photos; Preview opens a real product in that design, Activate puts it live.
 */
export function ProductDesignPicker({ live, sample, photos }: { live: ProductDesign; sample: string | null; photos: string[] }) {
  const [current, setCurrent] = useState(live);
  const [busy, setBusy] = useState<ProductDesign | null>(null);
  const [, start] = useTransition();

  function activate(d: ProductDesign) {
    setBusy(d);
    start(async () => {
      const r = await saveProductDesign(d);
      if (r.ok) {
        setCurrent(d);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
      notify(r.ok, r.message);
      setBusy(null);
    });
  }

  const info = PRODUCT_DESIGN_INFO[current];
  const others = PRODUCT_DESIGNS.filter((d) => d !== current);
  const preview = (d: ProductDesign, cls: string, label = 'Preview') =>
    sample && (
      <a href={`/product/${sample}/preview/${d}`} target="_blank" rel="noopener noreferrer" className={cls}>
        <Icon name="eye" size={15} /> {label}
      </a>
    );

  return (
    <div className="space-y-6">
      {!sample && <p className="rounded-xl bg-warn/10 px-4 py-3 text-sm text-ink">Publish at least one product to preview the designs on your own website.</p>}

      {/* The design in use, large. */}
      <section className="card grid overflow-hidden lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <div className="border-b border-line bg-soft p-4 sm:p-6 lg:border-b-0 lg:border-r">
          <Mockup design={current} photos={photos} size="lg" />
        </div>
        <div className="flex flex-col justify-center gap-3 p-5 sm:p-7">
          <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-ok/10 px-3 py-1 text-[12px] font-bold uppercase tracking-wider text-ok">
            <span className="h-2 w-2 rounded-full bg-ok" /> Live on your website
          </span>
          <h2 className="text-2xl font-bold tracking-tight">{info.name}</h2>
          <p className="text-[14px] leading-relaxed text-muted">{info.text}</p>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-[13.5px]">
            <dt className="text-muted">Best for</dt>
            <dd className="font-medium">{info.best}</dd>
            <dt className="text-muted">Used on</dt>
            <dd className="font-medium">Every product page</dd>
          </dl>
          <div className="flex flex-wrap gap-2 pt-1">{preview(current, 'btn btn-primary btn-sm', 'View on a product')}</div>
        </div>
      </section>

      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-lg font-bold">Other designs</h3>
        <p className="text-[13px] text-muted">Preview one on your own product, then press Activate to switch.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {others.map((d) => {
          const o = PRODUCT_DESIGN_INFO[d];
          return (
            <article key={d} className="card group flex flex-col overflow-hidden transition hover:-translate-y-0.5 hover:shadow-lg">
              <div className="relative border-b border-line bg-soft p-3">
                <Mockup design={d} photos={photos} size="sm" />
                {d === 'classic' && <span className="badge absolute left-2 top-2 bg-card shadow-sm">Original</span>}
              </div>
              <div className="flex flex-1 flex-col gap-1.5 p-4">
                <h4 className="text-[15px] font-bold">{o.name}</h4>
                <p className="line-clamp-3 text-[12.5px] leading-relaxed text-muted">{o.text}</p>
                <p className="flex items-start gap-1.5 text-[12px] font-semibold text-brand-ink"><Icon name="star" size={13} className="mt-0.5 shrink-0" /> {o.best}</p>
                <div className="mt-auto grid grid-cols-2 gap-2 pt-3">
                  {preview(d, 'btn btn-outline btn-sm')}
                  <button type="button" onClick={() => activate(d)} disabled={busy !== null} className={`btn btn-primary btn-sm ${sample ? '' : 'col-span-2'}`}>
                    {busy === d ? 'Saving…' : 'Activate'}
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}

/**
 * A small picture of a product page in each design, built from the website's
 * own product photos. Sized in em, so the same drawing works large and small.
 */
function Mockup({ design, photos, size }: { design: ProductDesign; photos: string[]; size: 'lg' | 'sm' }) {
  const pic = (i: number, cls: string) => {
    const p = photos.length ? photos[i % photos.length] : null;
    return (
      <span className={`relative block overflow-hidden bg-[color-mix(in_oklab,var(--brand)_20%,white)] ${cls}`}>
        {p && <ProductImage path={p} alt="" sizes={size === 'lg' ? '420px' : '200px'} />}
      </span>
    );
  };
  const line = (w: string, c = 'bg-ink/15', h = 'h-[0.42em]') => <span className={`block ${h} rounded-full ${c} ${w}`} />;
  const btn = (c: string, extra = 'rounded-[0.3em]', children?: ReactNode) => <span className={`flex h-[1.35em] items-center justify-center ${extra} ${c}`}>{children}</span>;
  const sizes = (cls: string) => <span className="flex gap-[0.3em]">{[0, 1, 2, 3].map((i) => <span key={i} className={`block h-[1.1em] w-[1.5em] border border-ink/30 ${cls}`} />)}</span>;
  const ticks = (n: number) => (
    <span className="grid grid-cols-2 gap-[0.3em]">
      {Array.from({ length: n }, (_, i) => <span key={i} className="flex items-center gap-[0.25em]"><span className="block h-[0.55em] w-[0.55em] shrink-0 rounded-full bg-ok" />{line('w-full', 'bg-ink/12', 'h-[0.32em]')}</span>)}
    </span>
  );
  const fold = (n: number) => <span className="block space-y-[0.35em] border-t border-ink/10 pt-[0.35em]">{Array.from({ length: n }, (_, i) => <span key={i} className="flex items-center justify-between border-b border-ink/10 pb-[0.35em]">{line('w-1/2', 'bg-ink/30', 'h-[0.36em]')}<span className="text-[0.6em] leading-none text-ink/50">+</span></span>)}</span>;

  let body: ReactNode;
  if (design === 'classic') {
    body = (
      <div className="grid h-full grid-cols-[1.3em_1.1fr_1fr_0.85fr] gap-[0.6em]">
        <div className="space-y-[0.3em]">{[0, 1, 2, 3].map((i) => pic(i, 'aspect-square rounded-[0.2em]'))}</div>
        {pic(0, 'h-full rounded-[0.3em]')}
        <div className="space-y-[0.45em] pt-[0.2em]">
          {line('w-1/2', 'bg-brand/60', 'h-[0.35em]')}{line('w-full', 'bg-ink/55', 'h-[0.6em]')}{line('w-2/3', 'bg-ink/55', 'h-[0.6em]')}
          <span className="block border-y border-ink/10 py-[0.4em]">{line('w-2/5', 'bg-ink/70', 'h-[0.7em]')}</span>
          {sizes('rounded-[0.25em]')}{line('w-full')}{line('w-4/5')}{line('w-3/5')}
        </div>
        <div className="space-y-[0.45em] self-start rounded-[0.35em] border border-ink/15 p-[0.45em]">
          {line('w-2/3', 'bg-ink/70', 'h-[0.6em]')}{line('w-full', 'bg-ink/12', 'h-[0.32em]')}{line('w-1/2', 'bg-ok/70', 'h-[0.35em]')}
          {btn('border border-ink/30')}{btn('bg-brand')}{line('w-full', 'bg-ink/10', 'h-[0.3em]')}{line('w-4/5', 'bg-ink/10', 'h-[0.3em]')}
        </div>
      </div>
    );
  } else if (design === 'simple') {
    body = (
      <div className="grid h-full grid-cols-2 gap-[0.7em]">
        <div className="flex flex-col gap-[0.35em] rounded-[0.35em] border border-ink/12 p-[0.35em]">
          {pic(0, 'flex-1 rounded-[0.25em]')}
          <span className="grid grid-cols-4 gap-[0.3em]">{[0, 1, 2, 3].map((i) => pic(i, 'aspect-square rounded-[0.2em]'))}</span>
        </div>
        <div className="space-y-[0.5em] rounded-[0.35em] border border-ink/12 p-[0.6em]">
          {line('w-full', 'bg-ink/55', 'h-[0.6em]')}{line('w-1/3', 'bg-ink/20', 'h-[0.32em]')}
          <span className="flex items-center gap-[0.35em] border-y border-ink/10 py-[0.4em]">{line('w-[3em]', 'bg-brand', 'h-[0.7em]')}{line('w-[1.8em]', 'bg-ink/20', 'h-[0.35em]')}<span className="block h-[0.8em] w-[2em] rounded-[0.2em] bg-accent" /></span>
          {sizes('rounded-[0.2em]')}{line('w-1/2', 'bg-ok/60', 'h-[0.35em]')}
          <span className="flex gap-[0.3em]"><span className="block h-[1.35em] w-[2.6em] rounded-[0.25em] border border-ink/25" /><span className="flex-1">{btn('bg-brand')}</span></span>
          {btn('bg-accent')}{ticks(4)}
        </div>
      </div>
    );
  } else if (design === 'boutique') {
    body = (
      <div className="grid h-full grid-cols-[1.45fr_1fr] gap-[0.9em]">
        <div className="grid grid-cols-[1.2em_1fr] gap-[0.35em]">
          <div className="space-y-[0.3em]">{[0, 1, 2].map((i) => pic(i, 'aspect-[3/4] rounded-[0.2em]'))}</div>
          {pic(0, 'h-full rounded-[0.4em]')}
        </div>
        <div className="space-y-[0.55em] pt-[0.3em]">
          {line('w-1/3', 'bg-ink/30', 'h-[0.3em]')}{line('w-full', 'bg-ink/70', 'h-[0.85em]')}{line('w-1/2', 'bg-ink/45', 'h-[0.6em]')}
          <span className="block border-t border-ink/10 pt-[0.5em]">{sizes('rounded-full')}</span>
          {btn('bg-ink', 'rounded-full')}{btn('border border-ink', 'rounded-full')}{fold(3)}
        </div>
      </div>
    );
  } else if (design === 'deal') {
    body = (
      <div className="grid h-full grid-cols-2 gap-[0.7em]">
        {pic(0, 'h-full rounded-[0.4em]')}
        <div className="space-y-[0.45em]">
          {line('w-full', 'bg-ink/65', 'h-[0.65em]')}
          <span className="relative block space-y-[0.35em] overflow-hidden rounded-[0.35em] bg-[color-mix(in_oklab,var(--brand)_12%,white)] p-[0.45em]">
            <span className="absolute right-0 top-0 h-[1em] w-[1.8em] rounded-bl-[0.35em] bg-bad" />
            {line('w-1/3', 'bg-brand/70', 'h-[0.3em]')}{line('w-1/2', 'bg-ink/75', 'h-[0.8em]')}<span className="block h-[0.7em] w-[3em] rounded-full bg-ok" />
          </span>
          {sizes('rounded-[0.25em]')}
          <span className="block rounded-[0.3em] border border-dashed border-brand/50 p-[0.35em]">{line('w-full', 'bg-ink/15', 'h-[0.3em]')}</span>
          {btn('bg-accent')}
          <span className="grid grid-cols-2 gap-[0.3em]">{btn('bg-[#25D366]')}{btn('bg-night')}</span>
          <span className="grid grid-cols-2 gap-[0.3em]">{[0, 1, 2, 3].map((i) => <span key={i} className="block h-[1em] rounded-[0.25em] border border-ink/12 bg-white" />)}</span>
        </div>
      </div>
    );
  } else {
    body = (
      <div className="grid h-full grid-cols-[1.5fr_1fr] gap-[0.9em]">
        <div className="grid grid-cols-2 grid-rows-[1.3fr_1fr] gap-[0.3em]">
          {pic(0, 'col-span-2 rounded-[0.3em]')}{pic(1, 'rounded-[0.3em]')}{pic(2, 'rounded-[0.3em]')}
        </div>
        <div className="space-y-[0.55em] pt-[0.3em]">
          {line('w-1/3', 'bg-ink/30', 'h-[0.3em]')}{line('w-full', 'bg-ink/65', 'h-[0.75em]')}{line('w-2/5', 'bg-ink/50', 'h-[0.5em]')}
          <span className="block border-t border-ink/10 pt-[0.5em]">{sizes('')}</span>
          {btn('bg-ink', 'rounded-[0.15em]')}{btn('bg-brand', 'rounded-[0.15em]')}{fold(3)}
        </div>
      </div>
    );
  }

  return (
    <div className={`mx-auto w-full overflow-hidden rounded-[0.6em] bg-white shadow-md ring-1 ring-ink/10 ${size === 'lg' ? 'text-[clamp(9px,1.25vw,15px)]' : 'text-[clamp(6px,0.62vw,8.5px)]'}`} aria-hidden="true">
      {/* the website's top bar */}
      <div className="flex h-[2.2em] items-center justify-between border-b border-ink/10 px-[1em]">
        {line('w-[5em]', 'bg-brand', 'h-[0.8em]')}
        <span className="flex gap-[0.6em]">{[0, 1, 2, 3].map((i) => <span key={i}>{line('w-[2.2em]', 'bg-ink/20', 'h-[0.35em]')}</span>)}</span>
        <span className="flex gap-[0.4em]">{[0, 1].map((i) => <span key={i} className="block h-[0.8em] w-[0.8em] rounded-full bg-ink/25" />)}</span>
      </div>
      <div className="aspect-[16/9] p-[1em]">{body}</div>
    </div>
  );
}
