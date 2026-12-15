import { describe, expect, it } from 'vitest';
import { courierTrackUrl, orderWhatsappLink, orderWhatsappText, type WaOrder } from '@/lib/whatsapp';

const order: WaOrder = {
  public_ref: 'P27502',
  customer_name: 'Saykot',
  customer_phone: '01347201931',
  address: 'House 5, Road 2',
  area: 'Mohammadpur',
  district: 'Dhaka',
  total: '2060',
  delivery_charge: '110',
  paid_amount: '0',
  courier: null,
  courier_consignment_id: null,
  courier_tracking_code: null,
  items: [{ product_name: 'Courier Poly', variant_label: 'White', unit_price: '3.9', quantity: 500 }],
};
const shop = { store: 'PackKoro', site: 'https://packkoro.com/' };

describe('order WhatsApp message', () => {
  it('fills the order in and leaves out the courier part before the parcel is booked', () => {
    const t = orderWhatsappText(order, shop);
    expect(t).toContain('প্রিয় *Saykot*');
    expect(t).toContain('PackKoro-কে বেছে নেওয়ার জন্য ধন্যবাদ');
    expect(t).toContain('1. *Courier Poly (White)*\n• 500 pcs × ৳3.9 = ৳1,950');
    expect(t).toContain('৳1,950 + ৳110 = *৳2,060 Total*');
    expect(t).toContain('ঠিকানা: House 5, Road 2, Mohammadpur, Dhaka');
    expect(t).toContain('https://packkoro.com/track?ref=P27502');
    expect(t).toContain('🌐 packkoro.com');
    expect(t).not.toContain('COURIER & TRACKING');
    expect(t).not.toContain('Paid:');
    expect(t).not.toMatch(/\{\w+\}/);
  });

  it('shows the courier, its tracking page and what is still to pay once booked and part-paid', () => {
    const booked = { ...order, paid_amount: 500, courier: 'steadfast', courier_consignment_id: '99', courier_tracking_code: 'SF12AB' };
    const t = orderWhatsappText(booked, shop);
    expect(t).toContain('Courier: Steadfast | Invoice: P27502');
    expect(t).toContain('https://steadfast.com.bd/t/SF12AB');
    expect(t).toContain('*Paid:* ৳500 | *Due:* ৳1,560');
    expect(courierTrackUrl({ ...booked, courier: 'pathao' })).toBe('https://merchant.pathao.com/tracking?consignment_id=99&phone=01347201931');
  });

  it('uses the shop’s own text and builds the wa.me link', () => {
    expect(orderWhatsappText(order, { ...shop, text: 'Hi {name}, order {order}: ৳{total}' })).toBe('Hi Saykot, order P27502: ৳2,060');
    const link = orderWhatsappLink(order, { ...shop, text: 'Hi {name}' });
    expect(link).toBe('https://api.whatsapp.com/send?phone=8801347201931&text=Hi%20Saykot');
  });
});
