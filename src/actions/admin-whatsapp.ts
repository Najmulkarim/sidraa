'use server';

import { revalidatePath } from 'next/cache';
import { requirePermission } from '@/lib/auth';
import { DEFAULT_WA_ORDER_TEXT } from '@/lib/whatsapp';
import type { ActionState } from '@/lib/types';

/** Settings → Store & contact: the "order confirmed" WhatsApp message. The built-in text is kept as empty. */
export async function saveWhatsappText(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const { supabase } = await requirePermission('store_settings');
  const text = String(fd.get('waText') ?? '').replace(/\r\n/g, '\n').trim();
  if (text.length > 3000) return { ok: false, message: 'At most 3000 characters.' };
  const value = !text || text === DEFAULT_WA_ORDER_TEXT ? null : text;
  const { error } = await supabase.from('store_settings').update({ whatsapp_order_text: value }).eq('id', 1);
  if (error) return { ok: false, message: 'Could not save. Please try again.' };
  revalidatePath('/admin/settings');
  revalidatePath('/admin/orders');
  return { ok: true, message: value ? 'WhatsApp message saved.' : 'WhatsApp message saved (the standard text).' };
}
