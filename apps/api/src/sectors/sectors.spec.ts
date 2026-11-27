import { BadRequestException } from '@nestjs/common';
import { parseBoundary } from './geometry';
import { validateSchedule } from './sectors.service';

const square = [
  [-70.14, -15.505],
  [-70.125, -15.505],
  [-70.125, -15.488],
  [-70.14, -15.488],
  [-70.14, -15.505],
];

describe('parseBoundary', () => {
  it('acepta un Polygon y un MultiPolygon de Juliaca', () => {
    expect(parseBoundary({ type: 'Polygon', coordinates: [square] }).ok).toBe(true);
    expect(parseBoundary({ type: 'MultiPolygon', coordinates: [[square]] }).ok).toBe(true);
  });

  it('rechaza polígonos sin cerrar', () => {
    const open = square.slice(0, 4).concat([[-70.13, -15.5]]);
    expect(parseBoundary({ type: 'Polygon', coordinates: [open] })).toEqual({
      ok: false,
      error: expect.stringMatching(/debe cerrarse/),
    });
  });

  it('detecta coordenadas invertidas [latitud, longitud]', () => {
    const swapped = square.map(([lng, lat]) => [lat, lng]);
    expect(parseBoundary({ type: 'Polygon', coordinates: [swapped] })).toEqual({
      ok: false,
      error: expect.stringMatching(/\[longitud, latitud\]/),
    });
  });

  it('rechaza otros tipos de geometría', () => {
    expect(parseBoundary({ type: 'Point', coordinates: [-70.13, -15.5] })).toEqual({
      ok: false,
      error: 'El límite debe ser un GeoJSON de tipo Polygon o MultiPolygon',
    });
  });
});

describe('validateSchedule', () => {
  it('acepta turnos distintos en el mismo día y en días diferentes', () => {
    expect(() =>
      validateSchedule([
        { dayOfWeek: 1, startTime: '05:00', endTime: '10:00' },
        { dayOfWeek: 1, startTime: '17:00', endTime: '20:00' },
        { dayOfWeek: 2, startTime: '05:00', endTime: '10:00' },
      ]),
    ).not.toThrow();
  });

  it('acepta turnos que se tocan sin superponerse', () => {
    expect(() =>
      validateSchedule([
        { dayOfWeek: 3, startTime: '05:00', endTime: '08:00' },
        { dayOfWeek: 3, startTime: '08:00', endTime: '10:00' },
      ]),
    ).not.toThrow();
  });

  it('rechaza turnos superpuestos el mismo día', () => {
    expect(() =>
      validateSchedule([
        { dayOfWeek: 1, startTime: '05:00', endTime: '10:00' },
        { dayOfWeek: 1, startTime: '09:00', endTime: '12:00' },
      ]),
    ).toThrow(/se superponen/);
  });

  it('rechaza turnos con la hora de fin antes del inicio', () => {
    expect(() =>
      validateSchedule([{ dayOfWeek: 1, startTime: '10:00', endTime: '06:00' }]),
    ).toThrow(BadRequestException);
  });
});
