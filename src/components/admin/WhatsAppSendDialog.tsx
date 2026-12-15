'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../icons';

/**
 * Orders list → green Send: the order message, ready for WhatsApp.
 * The message is copied at once; Send opens the chat in WhatsApp Web (computer) or the WhatsApp app (phone).
 * The Windows WhatsApp app drops a long message from a link, so pasting is always the sure way.
 */
export function WhatsAppSendDialog({ name, phone, text, onClose }: { name: string; phone: string; text: string; onClose: () => void }) {
  const [copied, setCopied] = useState<boolean | null>(null);
  const digits = phone.replace(/\D/g, '');
  const intl = digits.startsWith('880') ? digits : `88${digits}`;
  const q = `phone=${intl}&text=${encodeURIComponent(text)}`;
  const phoneUser = typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);

  const copy = () => navigator.clipboard?.writeText(text).then(() => setCopied(true), () => setCopied(false)) ?? setCopied(false);
  useEffect(() => { copy(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const btn = 'flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-[14px] font-bold';
  // One Send: WhatsApp Web on a computer (the Windows app drops a long message), the WhatsApp app on a phone.
  const sendHref = phoneUser ? `https://api.whatsapp.com/send?${q}` : `https://web.whatsapp.com/send?${q}`;

  return createPortal(
    <div className="eh fixed inset-0 z-50 grid place-items-center bg-night/50 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="wa-send-title" onClick={onClose}>
      <div className="flex max-h-[92dvh] w-full max-w-md flex-col overflow-hidden rounded-2xl bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-3 border-b border-line px-5 py-4">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#25d366] text-white"><Icon name="whatsapp" size={18} strokeWidth={2} /></span>
          <div className="min-w-0 flex-1">
            <h2 id="wa-send-title" className="font-semibold">Order message on WhatsApp</h2>
            <p className="truncate text-[12.5px] text-muted">{name} · {phone}</p>
          </div>
          <button type="button" onClick={onClose} className="grid h-8 w-8 place-items-center rounded-lg text-muted hover:bg-soft" aria-label="Close"><Icon name="x" size={16} /></button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto bg-[#efe7dd] p-4">
          <p className="whitespace-pre-wrap rounded-lg rounded-tl-none bg-white p-3 text-[13px] leading-relaxed shadow-sm">{text}</p>
        </div>

        <div className="space-y-3 border-t border-line p-4">
          <button type="button" onClick={copy} className={`${btn} w-full ${copied ? 'bg-ok/10 text-ok' : 'bg-night text-white'}`}>
            <Icon name={copied ? 'check' : 'copy'} size={16} />{copied ? 'Message copied' : 'Copy message'}
          </button>
          <a href={sendHref} target={phoneUser ? '_blank' : 'ehelper-whatsapp'} rel="noreferrer" onClick={onClose} className={`${btn} w-full bg-[#25d366] text-white hover:brightness-95`}>
            <Icon name="whatsapp" size={17} strokeWidth={2} />Send
          </a>
          <p className="text-[12.5px] leading-snug text-muted">
            The chat opens with the message written. <b className="text-ink">If the box is empty</b>, click in it, press <b className="text-ink">Ctrl + V</b> (phone: long-press → Paste), then Send.
          </p>
        </div>
      </div>
    </div>,
    document.body,
  );
}
