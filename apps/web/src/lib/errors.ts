import type { Translate } from '../i18n';
import { ApiError } from './api';

/** Mensaje legible para el usuario a partir de cualquier error de la API. */
export function errorMessage(error: unknown, t: Translate): string {
  if (error instanceof ApiError) {
    if (error.status === 0) return t('common.networkError');
    if (error.status >= 500) return t('common.unexpectedError');
    return error.message;
  }
  return t('common.unexpectedError');
}
