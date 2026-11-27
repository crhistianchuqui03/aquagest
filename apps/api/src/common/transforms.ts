import { Transform } from 'class-transformer';

/** Elimina espacios al inicio y al final de un texto. */
export const Trim = () =>
  Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));

/** Normaliza correos: sin espacios y en minúsculas. */
export const NormalizeEmail = () =>
  Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value));
