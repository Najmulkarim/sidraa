'use client';

import { useRef, useState } from 'react';
import { ProductNote } from '../shop/ProductNote';

const MAX = 2000;

/**
 * Admin › Products › Note: an optional box on the product page. Select text
 * and press B (bold), Big or Small; the preview shows it as customers will.
 * Left empty, the product page shows no note.
 */
export function NoteEditor({ defaultValue, name = 'note', id = 'note' }: { defaultValue: string; name?: string; id?: string }) {
  const [value, setValue] = useState(defaultValue);
  const box = useRef<HTMLTextAreaElement>(null);

  function wrap(open: string, close: string) {
    const el = box.current;
    if (!el) return;
    const { selectionStart: a, selectionEnd: b } = el;
    const picked = value.slice(a, b);
    // Already marked: the same button takes the mark off (like a switch), never marks twice.
    const inside = picked.startsWith(open) && picked.endsWith(close) && picked.length >= open.length + close.length;
    const around = !inside && value.slice(a - open.length, a) === open && value.slice(b, b + close.length) === close;
    if (inside || around) {
      const from = inside ? a : a - open.length;
      const to = inside ? b : b + close.length;
      const bare = inside ? picked.slice(open.length, picked.length - close.length) : picked;
      setValue(value.slice(0, from) + bare + value.slice(to));
      requestAnimationFrame(() => { el.focus(); el.setSelectionRange(from, from + bare.length); });
      return;
    }
    // Nothing selected: add the marks with a word to replace.
    const inner = picked || 'text';
    const next = `${value.slice(0, a)}${open}${inner}${close}${value.slice(b)}`.slice(0, MAX);
    setValue(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(a + open.length, a + open.length + inner.length);
    });
  }

  const btn = 'rounded-md border border-line bg-white px-3 py-1.5 text-[13px] text-night transition hover:border-night';
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" onClick={() => wrap('**', '**')} className={`${btn} font-extrabold`} title="Bold">B</button>
        <button type="button" onClick={() => wrap('[big]', '[/big]')} className={`${btn} text-[15px] font-semibold`} title="Bigger text">A+ Big</button>
        <button type="button" onClick={() => wrap('[small]', '[/small]')} className={`${btn} text-[12px]`} title="Smaller text">A− Small</button>
        {value && <button type="button" onClick={() => setValue('')} className="ml-auto text-[12.5px] text-bad hover:underline">Clear note</button>}
      </div>
      <textarea
        ref={box}
        id={id}
        name={name}
        value={value}
        maxLength={MAX}
        rows={5}
        onChange={(e) => setValue(e.target.value)}
        placeholder={'e.g.\nNote:\n1. Free delivery on orders over ৳2,000.\n2. 10% cashback when you pay in advance by bKash.'}
        className="input min-h-0 resize-y font-mono text-[13.5px] leading-relaxed"
      />
      {value.trim() ? (
        <div>
          <p className="mb-1 text-[12px] font-semibold uppercase tracking-wide text-muted">Preview on the product page</p>
          <ProductNote note={value} />
        </div>
      ) : (
        <p className="text-[12.5px] text-muted">Empty — the product page shows no note.</p>
      )}
    </div>
  );
}
