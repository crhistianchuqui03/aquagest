import { BadRequestException } from '@nestjs/common';
import sharp from 'sharp';

export const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;

/** Reconoce el formato real por sus primeros bytes (no confía en la extensión ni en el MIME declarado). */
export function sniffImageType(buffer: Buffer): (typeof ALLOWED_IMAGE_TYPES)[number] | null {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    buffer.length >= 8 &&
    buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return 'image/png';
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

export interface ProcessedImage {
  buffer: Buffer;
  mimeType: 'image/jpeg';
  sizeBytes: number;
}

/** Lado mayor de la foto guardada: suficiente para ver el problema, liviana para datos móviles. */
const MAX_SIDE = 1600;

/**
 * Normaliza una foto subida por un ciudadano:
 * - verifica que sea JPEG, PNG o WebP de verdad;
 * - corrige la orientación y la reduce a 1600 px como máximo;
 * - la reescribe como JPEG SIN metadatos (EXIF puede traer la ubicación de su casa).
 */
export async function processPhoto(input: Buffer, maxBytes: number): Promise<ProcessedImage> {
  if (input.length > maxBytes) {
    throw new BadRequestException(
      `Cada foto puede pesar como máximo ${Math.round(maxBytes / 1048576)} MB`,
    );
  }
  if (!sniffImageType(input)) {
    throw new BadRequestException('Solo se aceptan fotos JPG, PNG o WebP');
  }
  try {
    const buffer = await sharp(input, { failOn: 'error', limitInputPixels: 50_000_000 })
      .rotate()
      .resize({ width: MAX_SIDE, height: MAX_SIDE, fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 80, mozjpeg: true })
      .toBuffer();
    return { buffer, mimeType: 'image/jpeg', sizeBytes: buffer.length };
  } catch {
    throw new BadRequestException('La foto está dañada o no se puede leer');
  }
}
