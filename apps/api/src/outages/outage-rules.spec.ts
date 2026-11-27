import {
  buildOutageMessage,
  formatOutageWindow,
  outageDedupeKey,
  validateOutageWindow,
} from './outage-rules';

const HOUR = 60 * 60 * 1000;
const now = new Date('2026-11-27T15:00:00Z'); // 10:00 en Lima

const window = (startInHours: number, durationHours: number, isEmergency = false) => ({
  startsAt: new Date(now.getTime() + startInHours * HOUR),
  endsAt: new Date(now.getTime() + (startInHours + durationHours) * HOUR),
  isEmergency,
});

describe('validateOutageWindow', () => {
  it('acepta un corte programado con 48 h o más de anticipación', () => {
    expect(validateOutageWindow(window(48, 8), now, 48)).toBeNull();
    expect(validateOutageWindow(window(72, 8), now, 48)).toBeNull();
  });

  it('rechaza un corte programado con menos de 48 h (regla Sunass)', () => {
    expect(validateOutageWindow(window(47, 8), now, 48)).toMatch(/48 horas de anticipación/);
  });

  it('permite cortes de emergencia sin anticipación, incluso ya iniciados', () => {
    expect(validateOutageWindow(window(1, 4, true), now, 48)).toBeNull();
    expect(validateOutageWindow(window(-1, 4, true), now, 48)).toBeNull();
  });

  it('rechaza intervalos invertidos, ya terminados o de más de 7 días', () => {
    expect(validateOutageWindow(window(60, -2), now, 48)).toMatch(/posterior/);
    expect(validateOutageWindow(window(-10, 2, true), now, 48)).toMatch(/ya habría terminado/);
    expect(validateOutageWindow(window(60, 24 * 8), now, 48)).toMatch(/7 días/);
  });

  it('puede omitir la regla de anticipación (al cambiar solo la hora de fin)', () => {
    expect(validateOutageWindow(window(10, 8), now, 48, { checkNotice: false })).toBeNull();
  });
});

describe('formato de avisos', () => {
  // 2026-11-30 es lunes; 13:00 UTC = 08:00 en Lima.
  const startsAt = new Date('2026-11-30T13:00:00Z');
  const endsAt = new Date('2026-11-30T21:00:00Z');

  it('muestra fecha y horas en hora de Lima', () => {
    expect(formatOutageWindow(startsAt, endsAt)).toBe('lunes 30 de noviembre, de 08:00 a 16:00');
  });

  it('arma el mensaje del corte programado', () => {
    const message = buildOutageMessage(
      {
        startsAt,
        endsAt,
        isEmergency: false,
        reason: 'Cambio de tubería',
        cancelReason: null,
        sectorName: 'Taparachi',
      },
      'SCHEDULED',
    );
    expect(message).toEqual({
      title: 'Corte de agua en Taparachi',
      body: 'Lunes 30 de noviembre, de 08:00 a 16:00. Motivo: Cambio de tubería. Almacena agua con anticipación.',
      url: '/app/cortes',
    });
  });

  it('distingue emergencia, reprogramación y cancelación', () => {
    const base = {
      startsAt,
      endsAt,
      reason: 'Rotura',
      cancelReason: 'Se reparó antes',
      sectorName: 'Chilla',
    };
    expect(buildOutageMessage({ ...base, isEmergency: true }, 'SCHEDULED').title).toBe(
      'Corte de emergencia en Chilla',
    );
    expect(buildOutageMessage({ ...base, isEmergency: false }, 'RESCHEDULED').body).toMatch(
      /^Nueva fecha: Lunes 30/,
    );
    expect(buildOutageMessage({ ...base, isEmergency: false }, 'CANCELLED').body).toBe(
      'Se canceló el corte del lunes 30 de noviembre, de 08:00 a 16:00. Se reparó antes',
    );
  });

  it('la clave de deduplicación cambia solo si cambia el horario anunciado', () => {
    const outage = { id: 'c-1', startsAt, endsAt };
    expect(outageDedupeKey(outage, 'SCHEDULED')).toBe(outageDedupeKey(outage, 'RESCHEDULED'));
    expect(
      outageDedupeKey({ ...outage, endsAt: new Date(endsAt.getTime() + HOUR) }, 'SCHEDULED'),
    ).not.toBe(outageDedupeKey(outage, 'SCHEDULED'));
    expect(outageDedupeKey(outage, 'CANCELLED')).toBe('outage:c-1:cancelled');
  });
});
