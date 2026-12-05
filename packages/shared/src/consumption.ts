/**
 * Análisis de consumo de agua a partir de lecturas acumuladas del medidor.
 * Lo usan la API (para guardar el resultado) y la web (vista previa mientras
 * el ciudadano escribe la lectura), así ambos dan siempre el mismo número.
 */

/** Lectura del medidor: fecha local AAAA-MM-DD y valor acumulado en m³. */
export interface ReadingPoint {
  readingDate: string;
  value: number;
}

export interface ConsumptionPeriod {
  from: string;
  to: string;
  days: number;
  /** m³ consumidos entre las dos lecturas. */
  consumption: number;
  /** Equivalente a 30 días, para comparar periodos de distinta duración. */
  monthly: number;
}

export type AnalysisStatus =
  | 'FIRST_READING'
  | 'INSUFFICIENT_HISTORY'
  | 'NORMAL'
  | 'ANOMALOUS'
  | 'LOWER_THAN_PREVIOUS'
  | 'NOT_AFTER_LAST';

export interface ConsumptionAnalysis {
  status: AnalysisStatus;
  /** Lectura anterior usada como base. */
  previous: ReadingPoint | null;
  days: number | null;
  consumption: number | null;
  monthly: number | null;
  /** Promedio mensual de los periodos anteriores. */
  average: number | null;
  deviationPercent: number | null;
  isAnomalous: boolean;
  /** Cuántos periodos anteriores se usaron para el promedio. */
  periodsUsed: number;
}

/** Periodos que se promedian (≈ últimos 6 meses con lecturas mensuales). */
export const HISTORY_PERIODS = 6;
/** Periodos mínimos para poder hablar de un consumo "anómalo". */
export const MIN_PERIODS = 2;

const DAY_MS = 24 * 60 * 60 * 1000;
const round = (n: number, decimals = 2) => Math.round(n * 10 ** decimals) / 10 ** decimals;
const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);

const byDate = (a: ReadingPoint, b: ReadingPoint) => a.readingDate.localeCompare(b.readingDate);

/** Consumo de cada periodo entre lecturas consecutivas (ordenadas por fecha). */
export function consumptionPeriods(readings: ReadingPoint[]): ConsumptionPeriod[] {
  const sorted = [...readings].sort(byDate);
  const periods: ConsumptionPeriod[] = [];
  for (let i = 1; i < sorted.length; i++) {
    const days = daysBetween(sorted[i - 1].readingDate, sorted[i].readingDate);
    const consumption = sorted[i].value - sorted[i - 1].value;
    if (days <= 0 || consumption < 0) continue;
    periods.push({
      from: sorted[i - 1].readingDate,
      to: sorted[i].readingDate,
      days,
      consumption: round(consumption, 3),
      monthly: round((consumption / days) * 30),
    });
  }
  return periods;
}

/**
 * Evalúa una lectura nueva contra el historial: consumo del periodo,
 * equivalente mensual y desviación sobre el promedio de los últimos periodos.
 */
export function analyzeReading(
  history: ReadingPoint[],
  next: ReadingPoint,
  thresholdPercent: number,
): ConsumptionAnalysis {
  const sorted = [...history].sort(byDate);
  const previous = sorted[sorted.length - 1] ?? null;
  const empty = {
    previous,
    days: null,
    consumption: null,
    monthly: null,
    average: null,
    deviationPercent: null,
    isAnomalous: false,
    periodsUsed: 0,
  };
  if (!previous) return { ...empty, status: 'FIRST_READING' };
  if (next.readingDate <= previous.readingDate) return { ...empty, status: 'NOT_AFTER_LAST' };
  if (next.value < previous.value) return { ...empty, status: 'LOWER_THAN_PREVIOUS' };

  const days = daysBetween(previous.readingDate, next.readingDate);
  const consumption = round(next.value - previous.value, 3);
  const monthly = round((consumption / days) * 30);
  const periods = consumptionPeriods(sorted).slice(-HISTORY_PERIODS);
  const average = periods.length
    ? round(periods.reduce((s, p) => s + p.monthly, 0) / periods.length)
    : null;

  if (periods.length < MIN_PERIODS || !average) {
    return {
      ...empty,
      status: 'INSUFFICIENT_HISTORY',
      days,
      consumption,
      monthly,
      average,
      periodsUsed: periods.length,
    };
  }
  const deviationPercent = round(((monthly - average) / average) * 100, 1);
  const isAnomalous = deviationPercent > thresholdPercent;
  return {
    status: isAnomalous ? 'ANOMALOUS' : 'NORMAL',
    previous,
    days,
    consumption,
    monthly,
    average,
    deviationPercent,
    isAnomalous,
    periodsUsed: periods.length,
  };
}
