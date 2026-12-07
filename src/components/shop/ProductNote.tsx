import type { ReactNode } from 'react';

/**
 * A product's note (Admin › Products › Note), shown in a box on the product
 * page above "About this item". Empty = no box. The text keeps its lines and
 * understands three marks, written by the editor's buttons:
 *   **bold**   [big]bigger text[/big]   [small]smaller text[/small]
 * Marks can sit inside each other (e.g. bold inside big). Everything else is
 * plain text: nothing typed here becomes HTML.
 */

const MARK = /\*\*([\s\S]+?)\*\*|\[big\]([\s\S]+?)\[\/big\]|\[small\]([\s\S]+?)\[\/small\]/g;

/** The note as React nodes. */
export function noteNodes(raw: string, depth = 0): ReactNode[] {
  // B pressed twice gives ****text****: read any run of 4+ stars as one bold mark.
  const text = depth ? raw : raw.replace(/\*{4,}/g, '**');
  const out: ReactNode[] = [];
  let last = 0;
  let n = 0;
  for (const m of text.matchAll(MARK)) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const inner = depth < 4 ? noteNodes(m[1] ?? m[2] ?? m[3] ?? '', depth + 1) : [m[1] ?? m[2] ?? m[3]];
    const key = `${depth}-${n++}`;
    if (m[1] !== undefined) out.push(<strong key={key} className="font-bold text-night">{inner}</strong>);
    else if (m[2] !== undefined) out.push(<span key={key} className="text-[1.2em] leading-snug">{inner}</span>);
    else out.push(<span key={key} className="text-[0.85em]">{inner}</span>);
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/** True when the note has something to show. */
export const hasNote = (note: string | null | undefined) => !!note && note.replace(/\*{4,}/g, '**').replace(MARK, '$1$2$3').trim().length > 0;

export function ProductNote({ note }: { note: string | null | undefined }) {
  if (!hasNote(note)) return null;
  // An empty line between parts is a small gap, not a whole blank line.
  // Line breaks typed on Windows arrive as \r\n: treat them the same.
  const parts = note!.replace(/\r\n?/g, '\n').trim().split(/\n[ \t]*\n+/);
  return (
    // Highlighted in the shop's own colour: a coloured left edge on a lightly tinted box.
    <section className="rounded-xl border border-l-4 border-[color-mix(in_oklab,var(--brand)_30%,var(--line))] border-l-brand bg-[color-mix(in_oklab,var(--brand)_7%,white)] px-4 py-3 text-[14.5px] leading-relaxed text-ink/85 shadow-[0_1px_3px_rgba(0,0,0,.05)]">
      {parts.map((part, i) => <p key={i} className={`whitespace-pre-line ${i ? 'mt-1' : ''}`}>{noteNodes(part)}</p>)}
    </section>
  );
}
