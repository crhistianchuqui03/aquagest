import { limaParts, TIMEZONE } from '@aquagest/shared';

const dateFormatter = new Intl.DateTimeFormat('es-PE', {
  timeZone: TIMEZONE,
  weekday: 'long',
  day: 'numeric',
  month: 'long',
});

const shortDateFormatter = new Intl.DateTimeFormat('es-PE', {
  timeZone: TIMEZONE,
  weekday: 'short',
  day: 'numeric',
  month: 'short',
});

const dateTimeFormatter = new Intl.DateTimeFormat('es-PE', {
  timeZone: TIMEZONE,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** "Lunes 30 de noviembre" en hora de Lima. */
export const formatLongDate = (iso: string): string =>
  capitalize(dateFormatter.format(new Date(iso)).replace(',', ''));

export const formatShortDate = (iso: string): string => shortDateFormatter.format(new Date(iso));

export const formatDateTime = (iso: string): string => dateTimeFormatter.format(new Date(iso));

/** "08:00 – 16:00" o, si cruza días, "08:00 – dom. 1 dic. 16:00". */
export function formatTimeRange(startIso: string, endIso: string): string {
  const start = limaParts(new Date(startIso));
  const end = limaParts(new Date(endIso));
  return start.dateKey === end.dateKey
    ? `${start.time} – ${end.time}`
    : `${start.time} – ${formatShortDate(endIso)} ${end.time}`;
}

/** "jueves 17 de diciembre": para usar dentro de una frase. */
export const formatDateInline = (iso: string): string => {
  const text = formatLongDate(iso);
  return text.charAt(0).toLowerCase() + text.slice(1);
};
