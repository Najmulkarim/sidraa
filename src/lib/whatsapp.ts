/** wa.me link for a Bangladeshi number (01XXXXXXXXX → 8801XXXXXXXXX). Null without a usable number. */
export function whatsappLink(phone: string | null, text = ''): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, '');
  const intl = digits.startsWith('880') ? digits : digits.startsWith('0') ? `88${digits}` : digits;
  return intl.length >= 11 ? `https://wa.me/${intl}?text=${encodeURIComponent(text)}` : null;
}

/**
 * The "order confirmed" WhatsApp message the shop sends from Orders (one click, then Send).
 * {words} are filled in; a paragraph (lines between empty lines) whose word has nothing to show
 * is left out — e.g. the courier part before the parcel is booked.
 */
export const DEFAULT_WA_ORDER_TEXT = `🎉 *ORDER CONFIRMED!*
প্রিয় *{name}* ❤️
আপনার অর্ডারটি সফলভাবে কনফার্ম হয়েছে।
{store}-কে বেছে নেওয়ার জন্য ধন্যবাদ।

🚚 *COURIER & TRACKING*
Courier: {courier} | Invoice: {order}

🔗 *TRACK YOUR PARCEL*
{track}

👤 *CUSTOMER DETAILS*
নাম: {name}
মোবাইল: {phone}
ঠিকানা: {address}

📦 *ORDER DETAILS*
{items}

💰 *PAYMENT SUMMARY*
🧮 ৳{products} + ৳{delivery} = *৳{total} Total*

✅ *Paid:* ৳{paid} | *Due:* ৳{due}

━━━━━━━━━━━━━━
✅ *আপনার পার্সেলটি কনফার্ম করা হয়েছে।*
ধন্যবাদান্তে,
*{store} Team* ❤️
🌐 {site}`;

export const WA_WORDS = [
  ['{name}', 'customer’s name'], ['{phone}', 'mobile'], ['{address}', 'address'], ['{order}', 'order number'],
  ['{courier}', 'courier'], ['{track}', 'tracking link'], ['{items}', 'products'], ['{products}', 'products amount'],
  ['{delivery}', 'delivery charge'], ['{total}', 'total'], ['{paid}', 'paid'], ['{due}', 'to pay'], ['{store}', 'shop name'], ['{site}', 'website'],
] as const;

export type WaOrder = {
  public_ref: string;
  customer_name: string;
  customer_phone: string;
  address: string;
  area: string | null;
  district: string;
  total: number | string;
  delivery_charge?: number | string | null;
  paid_amount?: number | string | null;
  courier: string | null;
  courier_consignment_id: string | null;
  courier_tracking_code: string | null;
  items: { product_name: string; variant_label: string; unit_price: number | string; quantity: number }[];
};

const COURIER_NAME: Record<string, string> = { steadfast: 'Steadfast', pathao: 'Pathao' };
const amount = (n: number) => new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(n);

/** The courier's own tracking page for a booked parcel, else null. */
export function courierTrackUrl(o: Pick<WaOrder, 'courier' | 'courier_consignment_id' | 'courier_tracking_code' | 'customer_phone'>): string | null {
  if (o.courier === 'steadfast' && o.courier_tracking_code) return `https://steadfast.com.bd/t/${encodeURIComponent(o.courier_tracking_code)}`;
  if (o.courier === 'pathao' && o.courier_consignment_id) return `https://merchant.pathao.com/tracking?consignment_id=${encodeURIComponent(o.courier_consignment_id)}&phone=${encodeURIComponent(o.customer_phone)}`;
  return null;
}

/** The message for one order, from the shop's text (or the default). */
export function orderWhatsappText(o: WaOrder, shop: { store: string; site: string; text?: string | null }): string {
  const total = Number(o.total) || 0;
  const delivery = Number(o.delivery_charge ?? 0) || 0;
  const paid = Number(o.paid_amount ?? 0) || 0;
  const site = shop.site.replace(/\/+$/, '');
  const items = o.items
    .map((i, n) => {
      const price = Number(i.unit_price) || 0;
      const label = i.variant_label && i.variant_label !== 'Default' ? ` (${i.variant_label})` : '';
      return `${n + 1}. *${i.product_name}${label}*\n• ${i.quantity} pcs × ৳${amount(price)} = ৳${amount(price * i.quantity)}`;
    })
    .join('\n');
  const values: Record<string, string> = {
    name: o.customer_name.trim(),
    phone: o.customer_phone,
    address: [o.address, o.area, o.district].filter(Boolean).join(', '),
    order: o.public_ref,
    courier: o.courier && (o.courier_tracking_code || o.courier_consignment_id) ? (COURIER_NAME[o.courier] ?? o.courier) : '',
    track: courierTrackUrl(o) ?? `${site}/track?ref=${encodeURIComponent(o.public_ref)}`,
    items,
    products: amount(total - delivery),
    delivery: amount(delivery),
    total: amount(total),
    paid: paid > 0 ? amount(paid) : '',
    due: amount(Math.max(0, total - paid)),
    store: shop.store.trim() || 'our shop',
    site: site.replace(/^https?:\/\//, ''),
  };
  const text = shop.text?.trim() || DEFAULT_WA_ORDER_TEXT;
  return text
    .replace(/\r\n/g, '\n')
    .split(/\n\s*\n/)
    .filter((part) => !/\{(\w+)\}/.test(part) || [...part.matchAll(/\{(\w+)\}/g)].every((m) => values[m[1]!] !== ''))
    .map((part) => part.replace(/\{(\w+)\}/g, (m, k: string) => values[k] ?? m))
    .join('\n\n')
    .trim();
}

/**
 * WhatsApp link with the order message ready; null without a usable number.
 * api.whatsapp.com/send directly: wa.me only redirects there, and a long message can get lost on the way.
 */
export function orderWhatsappLink(o: WaOrder, shop: { store: string; site: string; text?: string | null }): string | null {
  const link = whatsappLink(o.customer_phone, orderWhatsappText(o, shop));
  return link ? link.replace(/^https:\/\/wa\.me\/(\d+)\?text=/, 'https://api.whatsapp.com/send?phone=$1&text=') : null;
}
