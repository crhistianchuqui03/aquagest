import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { ay } from './locales/ay';
import { es, type PartialMessages } from './locales/es';
import { qu } from './locales/qu';

export type Locale = 'es' | 'qu' | 'ay';

const CATALOGS: Record<Locale, PartialMessages> = { es, qu, ay };

/** Idiomas que se ofrecen en la interfaz: se activan cuando su traducción esté lista. */
export const AVAILABLE_LOCALES: Locale[] = ['es'];

const STORAGE_KEY = 'aquagest_locale';

type Params = Record<string, string | number>;
export type Translate = (key: string, params?: Params) => string;

function lookup(catalog: PartialMessages, key: string): string | undefined {
  let node: unknown = catalog;
  for (const part of key.split('.')) {
    if (typeof node !== 'object' || node === null) return undefined;
    node = (node as Record<string, unknown>)[part];
  }
  return typeof node === 'string' ? node : undefined;
}

/** Traduce una clave; si falta en el idioma elegido, usa el español. */
export function translate(locale: Locale, key: string, params?: Params): string {
  const template = lookup(CATALOGS[locale], key) ?? lookup(es, key) ?? key;
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in params ? String(params[name]) : match,
  );
}

interface I18nValue {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: Translate;
}

const I18nContext = createContext<I18nValue | null>(null);

function initialLocale(): Locale {
  try {
    const stored = localStorage.getItem(STORAGE_KEY) as Locale | null;
    if (stored && AVAILABLE_LOCALES.includes(stored)) return stored;
  } catch {
    // Almacenamiento bloqueado: se usa el idioma por defecto.
  }
  return 'es';
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(initialLocale);

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    document.documentElement.lang = next;
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Sin almacenamiento: el idioma dura solo esta visita.
    }
  }, []);

  const value = useMemo<I18nValue>(
    () => ({ locale, setLocale, t: (key, params) => translate(locale, key, params) }),
    [locale, setLocale],
  );
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  const value = useContext(I18nContext);
  // Fuera del proveedor (p. ej. en pruebas aisladas) se usa el español.
  return value ?? { locale: 'es', setLocale: () => undefined, t: (k, p) => translate('es', k, p) };
}

export const useT = (): Translate => useI18n().t;
