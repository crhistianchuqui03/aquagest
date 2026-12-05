import { BadRequestException } from '@nestjs/common';
import { IsOptional, Matches } from 'class-validator';
import {
  addDaysToDateKey,
  DATE_KEY_REGEX,
  lastDaysRange,
  limaDateTimeToIso,
} from '@aquagest/shared';

/** Periodo opcional en fechas locales de Lima (ambos días incluidos). */
export class DateRangeQueryDto {
  /** Desde (AAAA-MM-DD). Por defecto, hace 29 días. */
  @IsOptional()
  @Matches(DATE_KEY_REGEX, { message: 'Fecha "desde" inválida (AAAA-MM-DD)' })
  from?: string;

  /** Hasta (AAAA-MM-DD, incluido). Por defecto, hoy. */
  @IsOptional()
  @Matches(DATE_KEY_REGEX, { message: 'Fecha "hasta" inválida (AAAA-MM-DD)' })
  to?: string;
}

export interface ResolvedRange {
  from: string;
  to: string;
  /** Inicio del día "desde" en Lima (UTC). */
  start: Date;
  /** Inicio del día siguiente a "hasta" en Lima (límite exclusivo). */
  end: Date;
}

export const DEFAULT_RANGE_DAYS = 30;
export const MAX_RANGE_DAYS = 366;

/** Completa y valida el periodo; las fechas se interpretan en hora de Lima. */
export function resolveRange(query: DateRangeQueryDto, now: Date = new Date()): ResolvedRange {
  const defaults = lastDaysRange(DEFAULT_RANGE_DAYS, now);
  const to = query.to ?? defaults.to;
  const from = query.from ?? addDaysToDateKey(to, -(DEFAULT_RANGE_DAYS - 1));
  const start = parseDay(from);
  const end = new Date(parseDay(to).getTime() + 24 * 60 * 60 * 1000);
  if (start >= end) {
    throw new BadRequestException('La fecha "desde" debe ser anterior o igual a "hasta"');
  }
  if ((end.getTime() - start.getTime()) / 86_400_000 > MAX_RANGE_DAYS) {
    throw new BadRequestException(`El periodo no puede superar ${MAX_RANGE_DAYS} días`);
  }
  return { from, to, start, end };
}

function parseDay(dateKey: string): Date {
  try {
    const date = new Date(limaDateTimeToIso(dateKey, '00:00'));
    // Rechaza fechas imposibles como 2026-02-31 (Date las "corre" al mes siguiente).
    if (addDaysToDateKey(dateKey, 0) !== dateKey) throw new Error();
    return date;
  } catch {
    throw new BadRequestException(`Fecha inválida: ${dateKey}`);
  }
}
