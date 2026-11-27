import { limaParts, TIMEZONE } from '@aquagest/shared';
import type { NotificationMessage } from '../notifications/channels/channel';

const HOUR_MS = 60 * 60 * 1000;
const MAX_DURATION_MS = 7 * 24 * HOUR_MS;

export interface OutageWindow {
  startsAt: Date;
  endsAt: Date;
  isEmergency: boolean;
}

/**
 * Reglas del intervalo de un corte. Devuelve el mensaje de error o null.
 * Los cortes programados exigen la anticipación de Sunass (48 h por defecto);
 * los de emergencia solo deben no haber terminado.
 */
export function validateOutageWindow(
  window: OutageWindow,
  now: Date,
  noticeHours: number,
  options: { checkNotice: boolean } = { checkNotice: true },
): string | null {
  const { startsAt, endsAt, isEmergency } = window;
  if (endsAt <= startsAt) return 'La hora de fin debe ser posterior a la de inicio';
  if (endsAt.getTime() - startsAt.getTime() > MAX_DURATION_MS) {
    return 'Un corte no puede durar más de 7 días';
  }
  if (endsAt <= now) return 'El corte ya habría terminado: revisa las fechas';
  if (
    options.checkNotice &&
    !isEmergency &&
    startsAt.getTime() < now.getTime() + noticeHours * HOUR_MS
  ) {
    return (
      `Los cortes programados deben anunciarse con al menos ${noticeHours} horas de anticipación ` +
      '(Sunass). Si es un corte imprevisto, márcalo como emergencia.'
    );
  }
  return null;
}

export type OutageNoticeKind = 'SCHEDULED' | 'RESCHEDULED' | 'CANCELLED';

const dateFormatter = new Intl.DateTimeFormat('es-PE', {
  timeZone: TIMEZONE,
  weekday: 'long',
  day: 'numeric',
  month: 'long',
});

/** "sábado 30 de noviembre, de 08:00 a 16:00" (en hora de Lima). */
export function formatOutageWindow(startsAt: Date, endsAt: Date): string {
  const start = limaParts(startsAt);
  const end = limaParts(endsAt);
  const day = dateFormatter.format(startsAt).replace(',', '');
  if (start.dateKey === end.dateKey) return `${day}, de ${start.time} a ${end.time}`;
  return `${day} ${start.time} hasta el ${dateFormatter.format(endsAt).replace(',', '')} ${end.time}`;
}

export function buildOutageMessage(
  outage: OutageWindow & { reason: string; cancelReason: string | null; sectorName: string },
  kind: OutageNoticeKind,
): NotificationMessage {
  const when = formatOutageWindow(outage.startsAt, outage.endsAt);
  const url = '/app/cortes';
  if (kind === 'CANCELLED') {
    return {
      title: `Corte cancelado en ${outage.sectorName}`,
      body: `Se canceló el corte del ${when}.${outage.cancelReason ? ` ${outage.cancelReason}` : ''}`,
      url,
    };
  }
  const title =
    kind === 'RESCHEDULED'
      ? `Corte reprogramado en ${outage.sectorName}`
      : outage.isEmergency
        ? `Corte de emergencia en ${outage.sectorName}`
        : `Corte de agua en ${outage.sectorName}`;
  const prefix = kind === 'RESCHEDULED' ? 'Nueva fecha: ' : '';
  return {
    title,
    body: `${prefix}${capitalize(when)}. Motivo: ${outage.reason}. Almacena agua con anticipación.`,
    url,
  };
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Clave de deduplicación: identifica la ventana anunciada, no el registro. */
export function outageDedupeKey(
  outage: { id: string; startsAt: Date; endsAt: Date },
  kind: OutageNoticeKind,
): string {
  return kind === 'CANCELLED'
    ? `outage:${outage.id}:cancelled`
    : `outage:${outage.id}:${outage.startsAt.getTime()}-${outage.endsAt.getTime()}`;
}
