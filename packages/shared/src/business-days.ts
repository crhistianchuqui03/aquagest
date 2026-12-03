import { limaParts } from './time';

/**
 * Feriados nacionales del Perú (fechas fijas y Semana Santa) para 2026 y 2027.
 * IMPORTANTE: SEDA debe revisar esta lista cada año (pueden decretarse
 * feriados nuevos o días no laborables). Los feriados regionales de Puno se
 * agregan con la variable CLAIM_EXTRA_HOLIDAYS de la API.
 */
export const PERU_HOLIDAYS: readonly string[] = [
  // 2026 (Pascua: 5 de abril)
  '2026-01-01',
  '2026-04-02',
  '2026-04-03',
  '2026-05-01',
  '2026-06-07',
  '2026-06-29',
  '2026-07-23',
  '2026-07-28',
  '2026-07-29',
  '2026-08-06',
  '2026-08-30',
  '2026-10-08',
  '2026-11-01',
  '2026-12-08',
  '2026-12-09',
  '2026-12-25',
  // 2027 (Pascua: 28 de marzo)
  '2027-01-01',
  '2027-03-25',
  '2027-03-26',
  '2027-05-01',
  '2027-06-07',
  '2027-06-29',
  '2027-07-23',
  '2027-07-28',
  '2027-07-29',
  '2027-08-06',
  '2027-08-30',
  '2027-10-08',
  '2027-11-01',
  '2027-12-08',
  '2027-12-09',
  '2027-12-25',
];

const DAY_MS = 24 * 60 * 60 * 1000;

const keyToUtc = (key: string) => new Date(`${key}T00:00:00Z`);
const utcToKey = (date: Date) => date.toISOString().slice(0, 10);
const shiftKey = (key: string, days: number) =>
  utcToKey(new Date(keyToUtc(key).getTime() + days * DAY_MS));

export function isBusinessDay(
  dateKey: string,
  holidays: readonly string[] = PERU_HOLIDAYS,
): boolean {
  const weekday = keyToUtc(dateKey).getUTCDay();
  return weekday !== 0 && weekday !== 6 && !holidays.includes(dateKey);
}

/**
 * Fecha límite: el N-ésimo día hábil después del día de presentación (que no
 * cuenta), al final de ese día en hora de Lima (23:59:59 −05:00).
 */
export function addBusinessDays(
  from: Date,
  days: number,
  holidays: readonly string[] = PERU_HOLIDAYS,
): Date {
  let key = limaParts(from).dateKey;
  let added = 0;
  while (added < days) {
    key = shiftKey(key, 1);
    if (isBusinessDay(key, holidays)) added++;
  }
  return new Date(`${key}T23:59:59-05:00`);
}

/**
 * Días hábiles que quedan hasta la fecha límite (0 = vence hoy).
 * Si ya venció, devuelve un número negativo: los días hábiles de retraso.
 */
export function businessDaysLeft(
  now: Date,
  dueDate: Date,
  holidays: readonly string[] = PERU_HOLIDAYS,
): number {
  const today = limaParts(now).dateKey;
  const due = limaParts(dueDate).dateKey;
  const count = (fromKey: string, toKey: string) => {
    let n = 0;
    for (let k = shiftKey(fromKey, 1); k <= toKey; k = shiftKey(k, 1))
      if (isBusinessDay(k, holidays)) n++;
    return n;
  };
  // Vencido en fin de semana o feriado también cuenta como atrasado (mínimo −1).
  return today <= due ? count(today, due) : -Math.max(1, count(due, today));
}
