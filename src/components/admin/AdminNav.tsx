'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import type { Capability } from '@/lib/permissions';
import { Icon, type IconName } from '../icons';

/** need: any one of these capabilities shows the link. tone: badge colour. */
type Item = { href: string; label: string; icon: IconName; exact?: boolean; need?: Capability[]; tone?: 'brand' | 'warn' | 'ok' };

/**
 * The sidebar, grouped by job (Store set-up stays at the bottom). On computers each group folds open and shut
 * one at a time (Sales by default, or the group of the open page). Phones show every link in one sliding row.
 */
const GROUPS: { key: string; title: string; icon: IconName; items: Item[] }[] = [
  { key: 'overview', title: 'Overview', icon: 'grid', items: [{ href: '/admin', label: 'Dashboard', icon: 'grid', exact: true }] },
  {
    key: 'sales',
    title: 'Sales',
    icon: 'cart',
    items: [
      { href: '/admin/orders', label: 'Orders', icon: 'cart', need: ['orders'], tone: 'brand' },
      { href: '/admin/incomplete', label: 'Incomplete orders', icon: 'clock', need: ['orders'], tone: 'warn' },
      { href: '/admin/customers', label: 'Customers', icon: 'users', need: ['customers'] },
    ],
  },
  {
    key: 'products',
    title: 'Products',
    icon: 'box',
    items: [
      { href: '/admin/products', label: 'Products', icon: 'box', need: ['catalog'] },
      { href: '/admin/categories', label: 'Categories', icon: 'tag', need: ['catalog'] },
      { href: '/admin/collections', label: 'Collections', icon: 'grid', need: ['catalog'] },
      { href: '/admin/inventory', label: 'Inventory', icon: 'layers', need: ['inventory'], tone: 'ok' },
      { href: '/admin/reviews', label: 'Reviews', icon: 'star', need: ['catalog'], tone: 'brand' },
    ],
  },
  {
    key: 'marketing',
    title: 'Marketing',
    icon: 'megaphone',
    items: [
      { href: '/admin/coupons', label: 'Coupons', icon: 'ticket', need: ['catalog'] },
      { href: '/admin/landing-pages', label: 'Landing pages', icon: 'external', need: ['catalog'] },
    ],
  },
  {
    key: 'money',
    title: 'Money & reports',
    icon: 'chart',
    items: [
      { href: '/admin/reports', label: 'Reports', icon: 'chart', exact: true, need: ['revenue'] },
      { href: '/admin/reports/facebook-ads', label: 'Facebook Ads', icon: 'facebook', need: ['revenue'] },
      { href: '/admin/accounting', label: 'Accounting', icon: 'cash', need: ['revenue'] },
    ],
  },
];

/** Kept at the bottom of the sidebar: set-up pages used now and then. */
const STORE: Item[] = [
  { href: '/admin/homepage', label: 'Homepage', icon: 'home', need: ['store_settings'] },
  { href: '/admin/pages', label: 'Pages', icon: 'note', need: ['store_settings'] },
  { href: '/admin/settings', label: 'Settings', icon: 'settings', need: ['store_settings', 'courier_settings', 'marketing', 'staff'] },
  { href: '/admin/account', label: 'My account', icon: 'user' },
];

/** The folding group that holds this page, if any. */
function groupOf(path: string): string | null {
  return GROUPS.find((g) => g.key !== 'overview' && g.items.some((i) => (i.exact ? path === i.href : path === i.href || path.startsWith(`${i.href}/`))))?.key ?? null;
}

const BADGE_TITLE: Record<string, string> = { '/admin/orders': 'new orders waiting', '/admin/incomplete': 'checkouts left without ordering', '/admin/inventory': 'in stock', '/admin/reviews': 'reviews waiting for approval' };

export function AdminNav({ can, badges = {}, user }: { can: Capability[]; badges?: Record<string, number>; user: { name: string; role: string } }) {
  const path = usePathname();
  const has = new Set(can);
  // The Inventory badge is money (stock value at cost) for staff who may see costs.
  const money = has.has('catalog') || has.has('revenue');
  const nav = useRef<HTMLElement>(null);
  const visible = (i: Item) => !i.need || i.need.some((n) => has.has(n));

  // Phones show the menu as one sliding row: keep the open page's link in view.
  useEffect(() => {
    nav.current?.querySelector<HTMLElement>('[aria-current="page"]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [path]);

  // One group open at a time: Sales by default, the page's own group when you are in it. Opening another closes it.
  const [openKey, setOpenKey] = useState<string | null>(() => groupOf(path) ?? 'sales');
  useEffect(() => {
    const g = groupOf(path);
    if (g) setOpenKey(g);
  }, [path]);

  const isActive = (l: Item) => (l.exact ? path === l.href : path === l.href || path.startsWith(`${l.href}/`));

  const link = (l: Item) => {
    const active = isActive(l);
    const count = badges[l.href] ?? 0;
    return (
      <Link
        key={l.href}
        href={l.href}
        aria-current={active ? 'page' : undefined}
        title={l.label}
        className={`group relative flex items-center gap-3 whitespace-nowrap rounded-lg px-3 py-2.5 text-[13.5px] font-medium transition lg:py-[5px] lg:group-data-[nav=mini]/shell:justify-center lg:group-data-[nav=mini]/shell:px-0 lg:group-data-[nav=mini]/shell:py-2 ${
          active ? 'bg-[linear-gradient(105deg,var(--brand),var(--plum))] text-white shadow-[0_8px_20px_-10px_var(--brand)]' : 'text-white/75 hover:bg-white/8 hover:text-white'
        }`}
      >
        <Icon name={l.icon} size={18} className={active ? 'shrink-0' : 'shrink-0 transition group-hover:scale-110'} />
        <span className="lg:group-data-[nav=mini]/shell:hidden">{l.label}</span>
        {count > 0 && (
          <span
            title={l.href === '/admin/inventory' && money ? `Stock value at cost: ৳${count.toLocaleString('en-IN')}` : `${count} ${BADGE_TITLE[l.href] ?? ''}`}
            className={`ml-auto grid min-w-5 place-items-center rounded-full px-1.5 text-[11px] font-bold leading-5 tabular-nums lg:group-data-[nav=mini]/shell:absolute lg:group-data-[nav=mini]/shell:-right-1 lg:group-data-[nav=mini]/shell:-top-1 lg:group-data-[nav=mini]/shell:min-w-4 lg:group-data-[nav=mini]/shell:px-1 lg:group-data-[nav=mini]/shell:text-[9.5px] lg:group-data-[nav=mini]/shell:leading-4 ${l.href === '/admin/inventory' ? 'lg:group-data-[nav=mini]/shell:hidden ' : ''}${
              active ? 'bg-white text-brand-ink' : l.tone === 'warn' ? 'bg-warn text-white' : l.tone === 'ok' ? 'bg-ok text-white' : 'bg-brand text-white'
            }`}
          >
            {l.href === '/admin/inventory' ? `${money ? '৳' : ''}${count.toLocaleString('en-IN')}` : count > 99 ? '99+' : count}
          </span>
        )}
      </Link>
    );
  };

  const store = STORE.filter(visible);

  return (
    <nav ref={nav} aria-label="Admin" className="flex gap-1 overflow-x-auto px-3 pb-3 lg:flex-1 lg:flex-col lg:gap-0.5 lg:overflow-visible lg:pb-3 lg:group-data-[nav=mini]/shell:px-2">
      {GROUPS.map((g) => {
        const items = g.items.filter(visible);
        if (items.length === 0) return null;
        if (g.key === 'overview') {
          return (
            <div key={g.key} className="flex gap-1 lg:mb-2 lg:flex-col lg:gap-px lg:border-b lg:border-white/10 lg:pb-2.5">
              {items.map(link)}
            </div>
          );
        }
        const here = items.some(isActive);
        const isOpen = openKey === g.key;
        // Waiting work (new orders, unapproved reviews) shows on the folded title too.
        const waiting = items.filter((i) => i.href !== '/admin/inventory').reduce((n, i) => n + (badges[i.href] ?? 0), 0);
        return (
          <div key={g.key} className="flex gap-1 lg:block">
            {/* The group's own row: icon, name, waiting count, chevron. */}
            <button
              type="button"
              onClick={() => setOpenKey(isOpen ? null : g.key)}
              aria-expanded={isOpen}
              aria-controls={`nav-${g.key}`}
              title={isOpen ? 'Fold' : 'Open'}
              className={`group/head hidden w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-[13.5px] font-semibold transition lg:flex lg:group-data-[nav=mini]/shell:hidden ${isOpen ? 'text-white' : 'text-white/75 hover:bg-white/8 hover:text-white'}`}
            >
              <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg transition ${here ? 'bg-brand/25 text-accent ring-1 ring-brand/50' : isOpen ? 'bg-white/[0.08] text-accent' : 'bg-white/[0.05] text-white/60 group-hover/head:text-accent'}`}>
                <Icon name={g.icon} size={16} />
              </span>
              <span className="flex-1 truncate">{g.title}</span>
              {!isOpen && waiting > 0 && <span className="grid min-w-5 place-items-center rounded-full bg-brand px-1.5 text-[11px] font-bold leading-5 text-white">{waiting > 99 ? '99+' : waiting}</span>}
              <Icon name="chevron" size={15} className={`shrink-0 text-white/40 transition-transform duration-200 ${isOpen ? 'rotate-90' : ''}`} />
            </button>
            {/* grid 0fr → 1fr: a smooth fold. Mini (icons only) and phones always show the links. */}
            <div id={`nav-${g.key}`} className={`flex gap-1 lg:grid lg:transition-[grid-template-rows] lg:duration-200 lg:group-data-[nav=mini]/shell:grid-rows-[1fr] ${isOpen ? 'lg:grid-rows-[1fr]' : 'lg:grid-rows-[0fr]'}`}>
              <div className={`flex gap-1 lg:ml-[1.55rem] lg:min-h-0 lg:flex-col lg:gap-px lg:overflow-hidden lg:border-l lg:pl-2 ${isOpen ? 'lg:border-white/10 lg:py-0.5' : 'lg:border-transparent'} lg:group-data-[nav=mini]/shell:ml-0 lg:group-data-[nav=mini]/shell:overflow-visible lg:group-data-[nav=mini]/shell:border-0 lg:group-data-[nav=mini]/shell:pl-0`}>
                {items.map(link)}
              </div>
            </div>
          </div>
        );
      })}

      {/* Store set-up sits at the bottom, under the signed-in person. */}
      <div className="flex gap-1 lg:mt-auto lg:flex-col lg:gap-px lg:border-t lg:border-white/10 lg:pt-3">
        <p className="hidden px-3 pb-0.5 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-white/40 lg:block lg:group-data-[nav=mini]/shell:hidden">Store</p>
        {store.map(link)}
        <div className="mt-2 hidden items-center gap-3 rounded-xl bg-white/5 px-3 py-2 lg:flex lg:group-data-[nav=mini]/shell:justify-center lg:group-data-[nav=mini]/shell:bg-transparent lg:group-data-[nav=mini]/shell:px-0" title={`${user.name} · ${user.role}`}>
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[linear-gradient(135deg,var(--brand),var(--plum))] text-[13px] font-bold text-white">
            {user.name.trim().charAt(0).toUpperCase() || '?'}
          </span>
          <span className="min-w-0 leading-tight lg:group-data-[nav=mini]/shell:hidden">
            <span className="block truncate text-[13px] font-semibold text-white">{user.name}</span>
            <span className="block truncate text-[11.5px] text-white/50">{user.role}</span>
          </span>
        </div>
      </div>
    </nav>
  );
}
