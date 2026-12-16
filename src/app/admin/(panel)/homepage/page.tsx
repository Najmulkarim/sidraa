import type { Metadata } from 'next';
import { HomeBuilder, type PickCategory, type PickProduct } from '@/components/admin/HomeBuilder';
import { ProductDesignPicker } from '@/components/admin/ProductDesignPicker';
import { ThemePicker } from '@/components/admin/ThemePicker';
import Link from 'next/link';
import { Icon } from '@/components/icons';
import { parseStorefront } from '@/lib/storefront';
import { loadAllTags } from '@/lib/admin-data';
import { requirePermission } from '@/lib/auth';
import { isTheme, parseSettings, SECTION_TYPES, THEME_INFO, type HomeSection, type SectionType, type ThemeKey } from '@/lib/home-sections';

export const metadata: Metadata = { title: 'Homepage' };

type Row = { id: string; type: string; title: string | null; subtitle: string | null; enabled: boolean; sort_order: number; settings: unknown };
type ProductRow = { id: string; sku: string; name: string; status: string; images: { storage_path: string; sort_order: number }[] };

/** Themes (one click to go live) and each theme's sections: on/off, order, headings, pictures and products. */
export default async function HomepageAdminPage({ searchParams }: { searchParams: Promise<{ theme?: string; view?: string }> }) {
  const [{ supabase }, sp] = await Promise.all([requirePermission('store_settings'), searchParams]);

  // Product page tab: pick the product page design (the home page tab is below).
  if (sp.view === 'product') {
    const [{ data: st }, { data: recent }] = await Promise.all([
      supabase.from('store_settings').select('storefront').eq('id', 1).maybeSingle<{ storefront: unknown }>(),
      supabase.from('products').select('slug, images:product_images(storage_path, sort_order)').eq('status', 'published').order('created_at', { ascending: false }).limit(8),
    ]);
    const list = (recent ?? []) as { slug: string; images: { storage_path: string; sort_order: number }[] }[];
    // The drawings use the website's own photos: the first photo of each recent product.
    const photos = list.map((p) => [...p.images].sort((x, y) => x.sort_order - y.sort_order)[0]?.storage_path).filter((x): x is string => !!x);
    const sample = list.find((p) => p.images.length > 0) ?? list[0];
    return (
      <div className="space-y-6">
        <PageHead view="product" />
        <ProductDesignPicker live={parseStorefront(st?.storefront).product_design} sample={sample?.slug ?? null} photos={photos} />
      </div>
    );
  }
  // hidden_themes arrives with database update 0029; until then nothing is hidden.
  const withHidden = await supabase.from('store_settings').select('home_theme, hidden_themes').eq('id', 1).maybeSingle<{ home_theme: string; hidden_themes: string[] | null }>();
  const s: { home_theme: string; hidden_themes?: string[] | null } | null = withHidden.error
    ? (await supabase.from('store_settings').select('home_theme').eq('id', 1).maybeSingle<{ home_theme: string }>()).data
    : withHidden.data;
  const live: ThemeKey = isTheme(s?.home_theme) ? s.home_theme : 'luxora';
  const hidden: ThemeKey[] = (s?.hidden_themes ?? []).filter(isTheme).filter((t) => t !== live);
  const editing: ThemeKey = isTheme(sp.theme) && !hidden.includes(sp.theme) ? sp.theme : live;

  const [{ data: rows, error }, { data: cats }, { data: prods }, tags, { data: cols }] = await Promise.all([
    supabase.from('home_sections').select('id, type, title, subtitle, enabled, sort_order, settings').eq('theme', editing).order('sort_order').order('created_at'),
    supabase.from('categories').select('id, name, slug').order('sort_order').order('name'),
    supabase.from('products').select('id, sku, name, status, images:product_images(storage_path, sort_order)').neq('status', 'archived').order('name').limit(2000),
    loadAllTags(supabase),
    supabase.from('collections').select('id, name, slug').order('sort_order').order('name'),
  ]);

  const sections: HomeSection[] = ((rows ?? []) as Row[])
    .filter((r): r is Row & { type: SectionType } => (SECTION_TYPES as readonly string[]).includes(r.type))
    .map((r) => ({ id: r.id, type: r.type, title: r.title, subtitle: r.subtitle, enabled: r.enabled, sort_order: r.sort_order, settings: parseSettings(r.type, r.settings) }));
  const products: PickProduct[] = ((prods ?? []) as ProductRow[]).map((p) => ({
    id: p.id, sku: p.sku, name: p.name, status: p.status,
    image: [...p.images].sort((a, b) => a.sort_order - b.sort_order)[0]?.storage_path ?? null,
  }));

  return (
    <div className="space-y-6">
      <PageHead view="home" />

      <ThemePicker live={live} editing={editing} hidden={hidden} photos={products.filter((p) => p.status === 'published' && p.image).map((p) => p.image as string).slice(0, 8)} />

      <div id="sections" className="flex scroll-mt-20 flex-wrap items-baseline justify-between gap-2 border-t border-line pt-5">
        <h2 className="text-lg font-bold">
          Sections of <span className="text-brand-ink">{THEME_INFO[editing].name}</span>
          {editing === live ? <span className="badge badge-ok ml-2 align-middle">Live</span> : <span className="badge ml-2 align-middle">Not live</span>}
        </h2>
        <p className="text-[13px] text-muted">Switch on/off, drag ⠿ or use the arrows to reorder, open one to edit.</p>
      </div>
      {error ? (
        <p className="rounded-xl bg-bad/10 px-4 py-3 text-sm text-bad">Could not load the sections. Run the latest database update in Supabase, then reload.</p>
      ) : (
        <HomeBuilder key={editing} theme={editing} sections={sections} products={products} categories={(cats ?? []) as PickCategory[]} tags={tags} collections={(cols ?? []) as { id: string; name: string; slug: string }[]} />
      )}
    </div>
  );
}

/** Title, the Home page | Product page tabs and a link to the live website. */
function PageHead({ view }: { view: 'home' | 'product' }) {
  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Homepage</h1>
          <p className="text-sm text-muted">
            {view === 'home'
              ? <>Pick a theme and press <b>Activate</b> to make it your home page. Each theme keeps its own sections, so switching never loses your work.</>
              : <>Choose how every product page looks. <b>Preview</b> opens one of your products in that design; <b>Activate</b> puts it live on all products.</>}
          </p>
        </div>
        <a href="/" target="_blank" rel="noopener noreferrer" className="btn btn-outline btn-sm">View live website</a>
      </header>
      {/* Two big switch cards, so it is clear there are two separate parts to design. */}
      <nav className="grid gap-2 rounded-2xl bg-soft p-1.5 ring-1 ring-line grid-cols-[minmax(0,1fr)] sm:grid-cols-2" aria-label="What to design">
        {([
          { key: 'home', href: '/admin/homepage', icon: 'home', title: 'Home page', text: 'Theme, banners and sections of your front page' },
          { key: 'product', href: '/admin/homepage?view=product', icon: 'tag', title: 'Product page', text: 'How every product page looks · 5 designs' },
        ] as const).map((t) => {
          const on = view === t.key;
          return (
            <Link
              key={t.key}
              href={t.href}
              aria-current={on ? 'page' : undefined}
              className={`flex min-w-0 items-center gap-3 rounded-xl px-4 py-3 transition ${on ? 'bg-brand text-white shadow-md' : 'text-ink hover:bg-card hover:shadow-sm'}`}
            >
              <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-lg ${on ? 'bg-white/20 text-white' : 'bg-[color-mix(in_oklab,var(--brand)_12%,white)] text-brand ring-1 ring-brand/15'}`}>
                <Icon name={t.icon} size={20} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-bold leading-tight">{t.title}</span>
                <span className={`block truncate text-[12.5px] ${on ? 'text-white/80' : 'text-muted'}`}>{t.text}</span>
              </span>
              {on ? <Icon name="check" size={18} className="shrink-0" /> : <Icon name="arrow" size={16} className="shrink-0 text-muted" />}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
