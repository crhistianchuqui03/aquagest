/**
 * Utilidades de hora local de Juliaca (America/Lima).
 * Perú no usa horario de verano desde 1994: el desfase es fijo (UTC−5), así
 * que los cálculos no dependen de la zona horaria del dispositivo.
 */
export const LIMA_UTC_OFFSET = '-05:00';
const LIMA_OFFSET_MS = -5 * 60 * 60 * 1000;

export const TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;
export const DATE_KEY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export interface LimaParts {
  /** Fecha local en formato AAAA-MM-DD. */
  dateKey: string;
  /** Día ISO: 1 = lunes … 7 = domingo. */
  dayOfWeek: number;
  /** Minutos transcurridos desde la medianoche local. */
  minutes: number;
  /** Hora local HH:mm. */
  time: string;
}

const pad = (n: number) => String(n).padStart(2, '0');

export function limaParts(date: Date): LimaParts {
  const local = new Date(date.getTime() + LIMA_OFFSET_MS);
  const hours = local.getUTCHours();
  const mins = local.getUTCMinutes();
  return {
    dateKey: `${local.getUTCFullYear()}-${pad(local.getUTCMonth() + 1)}-${pad(local.getUTCDate())}`,
    dayOfWeek: local.getUTCDay() === 0 ? 7 : local.getUTCDay(),
    minutes: hours * 60 + mins,
    time: `${pad(hours)}:${pad(mins)}`,
  };
}

/** Convierte una fecha y hora locales de Lima en un instante ISO (UTC). */
export function limaDateTimeToIso(dateKey: string, time: string): string {
  if (!DATE_KEY_REGEX.test(dateKey) || !TIME_REGEX.test(time)) {
    throw new Error(`Fecha u hora inválida: ${dateKey} ${time}`);
  }
  return new Date(`${dateKey}T${time}:00${LIMA_UTC_OFFSET}`).toISOString();
}

export const timeToMinutes = (time: string): number => {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
};

export interface ScheduleSlot {
  dayOfWeek: number;
  startTime: string;
  endTime: string;
}

export type SupplyStatus =
  | { state: 'WITH_WATER'; until: string }
  | { state: 'LATER_TODAY'; startTime: string; endTime: string }
  | { state: 'NO_MORE_TODAY'; next: ScheduleSlot | null }
  | { state: 'NO_SCHEDULE' };

const byStart = (a: ScheduleSlot, b: ScheduleSlot) =>
  timeToMinutes(a.startTime) - timeToMinutes(b.startTime);

/** Estado del abastecimiento según el horario semanal y la hora actual de Lima. */
export function getSupplyStatus(slots: ScheduleSlot[], now: Date): SupplyStatus {
  if (slots.length === 0) return { state: 'NO_SCHEDULE' };
  const { dayOfWeek, minutes } = limaParts(now);
  const today = slots.filter((s) => s.dayOfWeek === dayOfWeek).sort(byStart);

  const current = today.find(
    (s) => timeToMinutes(s.startTime) <= minutes && minutes < timeToMinutes(s.endTime),
  );
  if (current) return { state: 'WITH_WATER', until: current.endTime };

  const later = today.find((s) => timeToMinutes(s.startTime) > minutes);
  if (later) return { state: 'LATER_TODAY', startTime: later.startTime, endTime: later.endTime };

  // Próximo turno en los siguientes 7 días.
  for (let offset = 1; offset <= 7; offset++) {
    const day = ((dayOfWeek - 1 + offset) % 7) + 1;
    const first = slots.filter((s) => s.dayOfWeek === day).sort(byStart)[0];
    if (first) return { state: 'NO_MORE_TODAY', next: first };
  }
  return { state: 'NO_MORE_TODAY', next: null };
}

/** true si dos turnos del mismo día se superponen. */
export function slotsOverlap(a: ScheduleSlot, b: ScheduleSlot): boolean {
  return (
    a.dayOfWeek === b.dayOfWeek &&
    timeToMinutes(a.startTime) < timeToMinutes(b.endTime) &&
    timeToMinutes(b.startTime) < timeToMinutes(a.endTime)
  );
}

/** Suma (o resta) días a una fecha AAAA-MM-DD. */
export function addDaysToDateKey(dateKey: string, days: number): string {
  const date = new Date(`${dateKey}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Periodo de los últimos N días en Lima, incluido hoy: { from, to } en AAAA-MM-DD. */
export function lastDaysRange(days: number, now: Date = new Date()): { from: string; to: string } {
  const to = limaParts(now).dateKey;
  return { from: addDaysToDateKey(to, -(days - 1)), to };
}
