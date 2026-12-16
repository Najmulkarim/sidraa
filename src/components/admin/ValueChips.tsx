'use client';

import { useState, type ClipboardEvent, type KeyboardEvent } from 'react';
import { splitValues } from '@/lib/variations';

/** Adds values that are not there yet (case ignored), in order. */
export function addValues(list: string[], more: string[]): string[] {
  const out = [...list];
  for (const v of more.map((s) => s.trim()).filter(Boolean)) if (!out.some((o) => o.toLowerCase() === v.toLowerCase())) out.push(v.slice(0, 60));
  return out;
}

/**
 * Shopify-style value box: type a value and press Enter (or a comma) and it
 * becomes a chip; × removes it, Backspace in an empty box removes the last.
 * Pasting "Red, Navy, White" makes three chips. What is still being typed is
 * kept in `draft` so the button can include it.
 */
export function ValueChips({ id, values, onChange, draft, onDraft, placeholder, disabled, quick }: {
  id: string;
  values: string[];
  onChange: (v: string[]) => void;
  draft: string;
  onDraft: (s: string) => void;
  placeholder: string;
  disabled?: boolean;
  quick?: { label: string; values: string[] }[];
}) {
  const [focus, setFocus] = useState(false);
  const commit = (text = draft) => {
    if (text.trim()) onChange(addValues(values, splitValues(text)));
    onDraft('');
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',' || e.key === ';') {
      e.preventDefault();
      commit();
    } else if (e.key === 'Backspace' && !draft && values.length) {
      onChange(values.slice(0, -1));
    }
  };
  const onPaste = (e: ClipboardEvent<HTMLInputElement>) => {
    const text = e.clipboardData.getData('text');
    if (!/[,;\n]/.test(text)) return;
    e.preventDefault();
    commit(draft + text);
  };

  return (
    <div className="min-w-0 space-y-1.5">
      <div
        className={`flex min-h-11 flex-wrap items-center gap-1.5 rounded-xl border bg-white px-2 py-1.5 transition ${focus ? 'border-brand ring-2 ring-brand/15' : 'border-line'} ${disabled ? 'opacity-50' : 'cursor-text'}`}
        onClick={() => !disabled && document.getElementById(id)?.focus()}
      >
        {values.map((v) => (
          <span key={v} className="inline-flex items-center gap-1 rounded-lg bg-tint py-1 pl-2.5 pr-1 text-[13px] font-medium text-ink">
            {v}
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); onChange(values.filter((x) => x !== v)); }}
              className="grid h-5 w-5 place-items-center rounded-md text-muted hover:bg-white hover:text-bad"
              aria-label={`Remove ${v}`}
            >
              ×
            </button>
          </span>
        ))}
        <input
          id={id}
          value={draft}
          disabled={disabled}
          onChange={(e) => onDraft(e.target.value)}
          onKeyDown={onKey}
          onPaste={onPaste}
          onFocus={() => setFocus(true)}
          onBlur={() => { setFocus(false); commit(); }}
          placeholder={values.length ? 'Add another…' : placeholder}
          className="w-24 min-w-0 flex-1 border-0 bg-transparent px-1 py-1 text-sm shadow-none outline-none ring-0 placeholder:text-muted/70 focus:border-0 focus:shadow-none focus:outline-none focus:ring-0 focus-visible:outline-none!"
        />
      </div>
      {quick && !disabled && (
        <div className="flex flex-wrap gap-1.5">
          {quick.map((q) => (
            <button key={q.label} type="button" onClick={() => onChange(addValues(values, q.values))} className="rounded-full border border-line px-2.5 py-0.5 text-[11.5px] text-muted hover:border-brand hover:text-brand">
              + {q.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
