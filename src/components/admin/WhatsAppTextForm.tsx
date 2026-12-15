'use client';

import { useState } from 'react';
import { saveWhatsappText } from '@/actions/admin-whatsapp';
import { DEFAULT_WA_ORDER_TEXT, orderWhatsappText, WA_WORDS } from '@/lib/whatsapp';
import { Icon } from '../icons';
import { FormMessage, PendingButton, useKeepValuesAction } from './ui';

const SAMPLE = {
  public_ref: 'P27502',
  customer_name: 'Rahima',
  customer_phone: '01712345678',
  address: 'House 5, Road 2, Block A',
  area: 'Mohammadpur',
  district: 'Dhaka',
  total: 2060,
  delivery_charge: 110,
  paid_amount: 0,
  courier: 'steadfast',
  courier_consignment_id: '123456',
  courier_tracking_code: 'SFR2512ABCD',
  items: [{ product_name: 'Cotton Panjabi', variant_label: 'Black / L', unit_price: 975, quantity: 2 }],
};

/** Settings → Store & contact: the message the Orders WhatsApp button writes for the customer. */
export function WhatsAppTextForm({ text: saved, store, site }: { text: string | null; store: string; site: string }) {
  const { state, onSubmit, pending } = useKeepValuesAction(saveWhatsappText);
  const [text, setText] = useState(saved || DEFAULT_WA_ORDER_TEXT);
  const preview = orderWhatsappText(SAMPLE, { store, site, text });

  return (
    <form onSubmit={onSubmit} className="card space-y-4 p-5">
      <div>
        <h2 className="flex items-center gap-2 font-semibold"><span className="grid h-7 w-7 place-items-center rounded-full bg-[#25d366] text-white"><Icon name="whatsapp" size={15} strokeWidth={2} /></span>WhatsApp order message</h2>
        <p className="text-sm text-muted">On <b>Orders</b>, a Confirmed, Ready to deliver or In courier order shows a green <b>Send</b> button by the phone number. It opens WhatsApp with this message written for that customer — just press Send. Free: it goes from your own WhatsApp.</p>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="field">
          <label className="label flex justify-between" htmlFor="wa-text"><span>Message</span>
            <button type="button" onClick={() => setText(DEFAULT_WA_ORDER_TEXT)} className="text-[12px] font-semibold text-brand hover:underline">Use the standard text</button></label>
          <textarea id="wa-text" name="waText" rows={22} maxLength={3000} value={text} onChange={(e) => setText(e.target.value)} className="input font-mono text-[12.5px] leading-relaxed" />
          <p className="hint">
            Filled in for each order: {WA_WORDS.map(([w, d], i) => <span key={w}>{i > 0 && ', '}<button type="button" onClick={() => setText((t) => `${t}${w}`)} className="font-mono font-semibold text-brand hover:underline">{w}</button> {d}</span>)}.
            {' '}A part (between empty lines) whose word has nothing yet is left out — e.g. the courier part before the parcel is booked. <span className="font-mono">*text*</span> is bold on WhatsApp.
          </p>
        </div>
        <div>
          <p className="label">The customer sees (sample order)</p>
          <div className="rounded-xl bg-[#efe7dd] p-3">
            <p className="whitespace-pre-wrap rounded-lg rounded-tl-none bg-white p-3 text-[13px] leading-relaxed shadow-sm">{preview}</p>
          </div>
        </div>
      </div>
      <FormMessage state={state} />
      <PendingButton pending={pending}>Save WhatsApp message</PendingButton>
    </form>
  );
}
