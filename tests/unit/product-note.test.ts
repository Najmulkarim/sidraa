import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { hasNote, ProductNote } from '@/components/shop/ProductNote';

const html = (note: string | null) => renderToStaticMarkup(createElement(ProductNote, { note }));

describe('product note (Admin › Products › Note)', () => {
  it('shows nothing when empty', () => {
    expect(hasNote(null)).toBe(false);
    expect(hasNote('   ')).toBe(false);
    expect(hasNote('** **')).toBe(false);
    expect(html('')).toBe('');
  });

  it('turns the marks into bold, big and small text, also inside each other', () => {
    const out = html('Note:\n1. **Free delivery** over ৳2,000\n[big]**10% cashback**[/big] [small]by bKash[/small]');
    expect(out).toContain('<strong class="font-bold text-night">Free delivery</strong>');
    expect(out).toContain('<span class="text-[1.2em] leading-snug"><strong class="font-bold text-night">10% cashback</strong></span>');
    expect(out).toContain('<span class="text-[0.85em]">by bKash</span>');
    expect(out).toContain('Note:\n1. ');
  });

  it('reads doubled bold marks (B pressed twice) as one bold', () => {
    const out = html('[big]****নোটঃ****[/big]\r\n১। **২৫০০ টাকার** উপরে');
    expect(out).toContain('<span class="text-[1.2em] leading-snug"><strong class="font-bold text-night">নোটঃ</strong></span>');
    expect(out).not.toContain('*');
  });

  it('never turns typed HTML into HTML', () => {
    const out = html('<img src=x onerror=alert(1)> **hi**');
    expect(out).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(out).not.toContain('<img');
  });
});
