import { render, screen } from '@testing-library/react';
import { limaDateTimeToIso, type Outage } from '@aquagest/shared';
import { urlBase64ToUint8Array } from '../lib/push';
import { boundaryToVertices, verticesToBoundary } from './PolygonEditor';
import { scheduleError } from './ScheduleEditor';
import { SupplyStatusCard } from './SupplyStatusCard';

const lima = (time: string, date = '2026-11-30') => new Date(limaDateTimeToIso(date, time));
const schedules = [{ dayOfWeek: 1, startTime: '05:00', endTime: '10:00' }];

describe('SupplyStatusCard', () => {
  it('muestra que hay agua y hasta qué hora', () => {
    render(<SupplyStatusCard sectorName="Centro" schedules={schedules} now={lima('07:00')} />);
    expect(screen.getByText('Hay agua ahora, hasta las 10:00')).toBeInTheDocument();
    expect(screen.getByText(/Agua hoy · Centro/)).toBeInTheDocument();
  });

  it('un corte en curso tiene prioridad sobre el horario', () => {
    const outage: Outage = {
      id: 'c-1',
      sectorId: 's-1',
      sectorName: 'Centro',
      startsAt: lima('06:00').toISOString(),
      endsAt: lima('14:00').toISOString(),
      reason: 'Mantenimiento',
      status: 'EN_CURSO',
      isEmergency: false,
      cancelReason: null,
      notifiedAt: null,
      createdAt: lima('00:00').toISOString(),
    };
    render(
      <SupplyStatusCard
        sectorName="Centro"
        schedules={schedules}
        outages={[outage]}
        now={lima('07:00')}
      />,
    );
    expect(screen.getByText('Corte en curso hasta las 14:00')).toBeInTheDocument();
  });
});

describe('PolygonEditor: conversión de vértices', () => {
  const vertices: [number, number][] = [
    [-15.505, -70.14],
    [-15.505, -70.125],
    [-15.488, -70.125],
  ];

  it('genera un Polygon cerrado con coordenadas [lng, lat]', () => {
    expect(verticesToBoundary(vertices)).toEqual({
      type: 'Polygon',
      coordinates: [
        [
          [-70.14, -15.505],
          [-70.125, -15.505],
          [-70.125, -15.488],
          [-70.14, -15.505],
        ],
      ],
    });
  });

  it('necesita al menos 3 vértices', () => {
    expect(verticesToBoundary(vertices.slice(0, 2))).toBeNull();
  });

  it('ida y vuelta conserva los vértices', () => {
    expect(boundaryToVertices(verticesToBoundary(vertices))).toEqual(vertices);
  });
});

describe('scheduleError', () => {
  it('acepta un horario válido', () => {
    expect(scheduleError([{ dayOfWeek: 1, startTime: '05:00', endTime: '10:00' }])).toBeNull();
  });

  it('detecta horas invertidas y superposiciones', () => {
    expect(scheduleError([{ dayOfWeek: 1, startTime: '10:00', endTime: '05:00' }])?.key).toBe(
      'sectorsAdmin.errOrder',
    );
    expect(
      scheduleError([
        { dayOfWeek: 1, startTime: '05:00', endTime: '10:00' },
        { dayOfWeek: 1, startTime: '09:00', endTime: '12:00' },
      ]),
    ).toEqual({ key: 'sectorsAdmin.errOverlap', params: { day: 1 } });
  });
});

describe('urlBase64ToUint8Array', () => {
  it('decodifica base64url sin relleno', () => {
    expect(Array.from(urlBase64ToUint8Array('AQID_-8'))).toEqual([1, 2, 3, 255, 239]);
  });
});
