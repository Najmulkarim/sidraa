import 'server-only';
import { createAdminClient } from '@/lib/supabase/admin';

/**
 * Payment screenshots (photo or PDF) in the private "payment-slips" bucket.
 * Only the server reads and writes them; staff open one through a signed
 * link that works for a few minutes.
 */
const BUCKET = 'payment-slips';
const TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' };
export const SLIP_MAX_BYTES = 4 * 1024 * 1024;

/** The slip from a form, if one was chosen. */
export function slipFrom(formData: FormData, name = 'slip'): File | null {
  const f = formData.get(name);
  return f instanceof File && f.size > 0 ? f : null;
}

/** Problem with the file, or null if it can be kept. */
export function slipProblem(file: File): string | null {
  if (!TYPES[file.type]) return 'Upload a photo (JPG, PNG) or a PDF of the slip';
  if (file.size > SLIP_MAX_BYTES) return 'The file is too big (at most 4 MB)';
  return null;
}

/** Stores the slip under <folder>/; returns its path, or null when it could not be saved. */
export async function saveSlip(file: File, folder: string): Promise<string | null> {
  if (slipProblem(file)) return null;
  const path = `${folder}/${crypto.randomUUID()}.${TYPES[file.type]}`;
  const { error } = await createAdminClient().storage.from(BUCKET).upload(path, Buffer.from(await file.arrayBuffer()), { contentType: file.type, upsert: false });
  if (error) {
    console.error('[slip] upload', error.message);
    return null;
  }
  return path;
}

/** A link to open the slip for 10 minutes. */
export async function slipUrl(path: string | null | undefined): Promise<string | undefined> {
  if (!path) return undefined;
  const { data } = await createAdminClient().storage.from(BUCKET).createSignedUrl(path, 600);
  return data?.signedUrl ?? undefined;
}
