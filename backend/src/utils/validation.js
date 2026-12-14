import sharp from 'sharp';
import { z, ZodError } from 'zod/v3';
import { badRequest } from './errors.js';

export function isRasterImageDataUrl(value) {
  const match = /^data:image\/(?:png|jpe?g|webp);base64,([A-Za-z0-9+/]+={0,2})$/i.exec(value);
  if (!match) return false;
  const payload = match[1];
  return payload.endsWith('=') ? payload.length % 4 === 0 : payload.length % 4 !== 1;
}

export async function verifyRasterImage(value) {
  if (!value) return;
  if (!isRasterImageDataUrl(value)) throw badRequest('Choose a valid PNG, JPEG, or WebP image.');
  const separator = value.indexOf(',');
  const format = value.slice(11, value.indexOf(';')).toLowerCase().replace(/^jpg$/, 'jpeg');
  try {
    const image = sharp(Buffer.from(value.slice(separator + 1), 'base64'), { limitInputPixels: 16_000_000 });
    const metadata = await image.metadata();
    if (metadata.format !== format) throw new Error('Image type mismatch');
    await image.stats();
  } catch {
    throw badRequest('The image could not be decoded. Choose a valid PNG, JPEG, or WebP image up to 16 megapixels.');
  }
}

export function validate(schema, input) {
  try {
    return schema.parse(input);
  } catch (error) {
    if (error instanceof ZodError) {
      throw badRequest('Validation failed', error.flatten());
    }
    throw error;
  }
}

