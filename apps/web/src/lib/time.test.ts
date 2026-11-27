import { getSupplyStatus, limaDateTimeToIso, limaParts, slotsOverlap } from '@aquagest/shared';

// Horario de ejemplo: lunes y martes con dos turnos, miércoles sin agua.
const schedule = [
  { dayOfWeek: 1, startTime: '05:00', endTime: '10:00' },
  { dayOfWeek: 1, startTime: '17:00', endTime: '20:00' },
  { dayOfWeek: 2, startTime: '06:00', endTime: '09:00' },
];
// 2026-11-30 es lunes. Lima = UTC−5.
const lima = (time: string, date = '2026-11-30') => new Date(limaDateTimeToIso(date, time));

describe('hora de Lima', () => {
  it('convierte fecha y hora local a UTC con desfase fijo −05:00', () => {
    expect(limaDateTimeToIso('2026-11-30', '08:00')).toBe('2026-11-30T13:00:00.000Z');
  });

  it('obtiene día ISO, fecha y minutos locales sin depender de la zona del equipo', () => {
    // 03:30 UTC del martes = 22:30 del lunes en Lima.
    expect(limaParts(new Date('2026-12-01T03:30:00Z'))).toEqual({
      dateKey: '2026-11-30',
      dayOfWeek: 1,
      minutes: 22 * 60 + 30,
      time: '22:30',
    });
  });

  it('el domingo es el día 7', () => {
    expect(limaParts(lima('12:00', '2026-11-29')).dayOfWeek).toBe(7);
  });
});

describe('getSupplyStatus', () => {
  it('indica que hay agua durante un turno', () => {
    expect(getSupplyStatus(schedule, lima('07:15'))).toEqual({
      state: 'WITH_WATER',
      until: '10:00',
    });
  });

  it('indica el próximo turno del mismo día', () => {
    expect(getSupplyStatus(schedule, lima('12:00'))).toEqual({
      state: 'LATER_TODAY',
      startTime: '17:00',
      endTime: '20:00',
    });
  });

  it('al terminar el día muestra el primer turno del siguiente día con servicio', () => {
    expect(getSupplyStatus(schedule, lima('21:00'))).toEqual({
      state: 'NO_MORE_TODAY',
      next: { dayOfWeek: 2, startTime: '06:00', endTime: '09:00' },
    });
    // Miércoles sin agua: el siguiente es el lunes.
    expect(getSupplyStatus(schedule, lima('10:00', '2026-12-02'))).toMatchObject({
      state: 'NO_MORE_TODAY',
      next: { dayOfWeek: 1, startTime: '05:00' },
    });
  });

  it('el fin del turno es exclusivo: a las 10:00 ya no hay agua', () => {
    expect(getSupplyStatus(schedule, lima('10:00')).state).toBe('LATER_TODAY');
  });

  it('avisa cuando el sector no tiene horario', () => {
    expect(getSupplyStatus([], lima('08:00'))).toEqual({ state: 'NO_SCHEDULE' });
  });
});

describe('slotsOverlap', () => {
  it('detecta superposición solo en el mismo día', () => {
    const a = { dayOfWeek: 1, startTime: '05:00', endTime: '10:00' };
    expect(slotsOverlap(a, { dayOfWeek: 1, startTime: '09:00', endTime: '11:00' })).toBe(true);
    expect(slotsOverlap(a, { dayOfWeek: 1, startTime: '10:00', endTime: '11:00' })).toBe(false);
    expect(slotsOverlap(a, { dayOfWeek: 2, startTime: '09:00', endTime: '11:00' })).toBe(false);
  });
});
