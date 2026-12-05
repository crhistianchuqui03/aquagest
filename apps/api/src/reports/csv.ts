import { limaParts } from '@aquagest/shared';

export type CsvValue = string | number | boolean | Date | null | undefined;

export interface CsvColumn<T> {
  header: string;
  value: (row: T) => CsvValue;
}

/** BOM UTF-8: Excel lo necesita para mostrar bien tildes y eñes. */
const BOM = '﻿';

/**
 * Genera un CSV (RFC 4180) separado por comas, con BOM y saltos CRLF.
 * Las fechas se escriben en hora de Lima (AAAA-MM-DD HH:mm).
 */
export function toCsv<T>(columns: CsvColumn<T>[], rows: T[]): string {
  const lines = [columns.map((c) => escapeCell(c.header))];
  for (const row of rows) lines.push(columns.map((c) => escapeCell(format(c.value(row)))));
  return BOM + lines.map((cells) => cells.join(',')).join('\r\n') + '\r\n';
}

function format(value: CsvValue): string {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) {
    const { dateKey, time } = limaParts(value);
    return `${dateKey} ${time}`;
  }
  if (typeof value === 'boolean') return value ? 'Sí' : 'No';
  return String(value);
}

/**
 * Escapa comillas, comas y saltos de línea. Además neutraliza la "inyección
 * de fórmulas": un texto del ciudadano que empiece con = + - @ se abriría
 * en Excel como fórmula, así que se antepone un apóstrofo.
 */
export function escapeCell(text: string): string {
  let safe = text;
  if (/^[=+\-@\t\r]/.test(safe) && !/^-?\d+(\.\d+)?$/.test(safe)) safe = `'${safe}`;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}
