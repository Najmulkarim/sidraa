import 'server-only';
import sharp from 'sharp';

/** Photos bigger than this (pixels on the long side, or bytes) are made smaller before they are stored. */
const MAX_SIDE = 1600;
const MAX_BYTES = 800 * 1024;

export type StoredPhoto = { bytes: Buffer; type: string; ext: string };

/**
 * An imported photo, ready to store: a big one is resized to 1600 px on its
 * long side and saved as WebP (much lighter for customers); a small one is
 * kept as it is. Anything that cannot be read is kept as it came.
 */
export async function compressPhoto(bytes: Buffer, kind: { type: string; ext: string }): Promise<StoredPhoto> {
  try {
    const img = sharp(bytes, { failOn: 'none', limitInputPixels: 100_000_000 });
    const meta = await img.metadata();
    const big = bytes.length > MAX_BYTES || (meta.width ?? 0) > MAX_SIDE || (meta.height ?? 0) > MAX_SIDE;
    if (!big) return { bytes, ...kind };
    const out = await img.rotate().resize({ width: MAX_SIDE, height: MAX_SIDE, fit: 'inside', withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
    return out.length < bytes.length ? { bytes: out, type: 'image/webp', ext: 'webp' } : { bytes, ...kind };
  } catch {
    return { bytes, ...kind };
  }
}
