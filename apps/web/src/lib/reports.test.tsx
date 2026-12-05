import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { lastDaysRange } from '@aquagest/shared';
import { BarList, StatTile } from '../components/dashboard';
import { auditChanges, formatAuditValue } from './audit';
import { filenameFrom, formatDuration, HEAT_STEPS, heatColor, heatLegend } from './reports';

describe('mapa de calor', () => {
  it('sin incidencias no pinta el sector', () => {
    expect(heatColor(0, 10)).toBeNull();
    expect(heatColor(3, 0)).toBeNull();
  });

  it('reparte en 5 tonos de claro a oscuro, el máximo es el más oscuro', () => {
    expect(heatColor(1, 10)).toBe(HEAT_STEPS[0]);
    expect(heatColor(5, 10)).toBe(HEAT_STEPS[2]);
    expect(heatColor(10, 10)).toBe(HEAT_STEPS[4]);
    expect(heatLegend(10)).toEqual([
      { color: HEAT_STEPS[0], from: 1, to: 2 },
      { color: HEAT_STEPS[1], from: 3, to: 4 },
      { color: HEAT_STEPS[2], from: 5, to: 6 },
      { color: HEAT_STEPS[3], from: 7, to: 8 },
      { color: HEAT_STEPS[4], from: 9, to: 10 },
    ]);
  });

  it('con pocos valores usa solo los tonos oscuros y la leyenda coincide', () => {
    expect(heatLegend(2)).toEqual([
      { color: HEAT_STEPS[3], from: 1, to: 1 },
      { color: HEAT_STEPS[4], from: 2, to: 2 },
    ]);
    expect(heatColor(1, 2)).toBe(HEAT_STEPS[3]);
    expect(heatColor(2, 2)).toBe(HEAT_STEPS[4]);
  });

  it('cada valor cae en el tramo de la leyenda de su color', () => {
    for (const max of [1, 3, 7, 13, 48]) {
      const legend = heatLegend(max);
      for (let v = 1; v <= max; v++) {
        const step = legend.find((s) => v >= s.from && v <= s.to);
        expect(step?.color).toBe(heatColor(v, max));
      }
    }
  });
});

describe('utilidades de reportes', () => {
  it('lee el nombre del archivo de Content-Disposition', () => {
    expect(filenameFrom('attachment; filename="aquagest-reclamos.csv"', 'x.csv')).toBe(
      'aquagest-reclamos.csv',
    );
    expect(filenameFrom(null, 'x.csv')).toBe('x.csv');
  });

  it('muestra horas o días según la duración', () => {
    expect(formatDuration(null)).toBeNull();
    expect(formatDuration(5.25)).toEqual({ value: '5.3', unit: 'hours' });
    expect(formatDuration(60)).toEqual({ value: '2.5', unit: 'days' });
  });

  it('el periodo de N días incluye hoy (hora de Lima)', () => {
    // 3 de diciembre, 23:30 en Lima (ya 4 de diciembre en UTC).
    expect(lastDaysRange(7, new Date('2026-12-04T04:30:00Z'))).toEqual({
      from: '2026-11-27',
      to: '2026-12-03',
    });
  });
});

describe('auditoría', () => {
  it('lista solo los campos que cambiaron', () => {
    expect(
      auditChanges(
        { status: 'RECIBIDO', assignedToId: null, note: 'x' },
        { status: 'EN_REVISION', assignedToId: null, note: 'x' },
      ),
    ).toEqual([{ field: 'status', before: 'RECIBIDO', after: 'EN_REVISION' }]);
  });

  it('una creación muestra todos los campos nuevos', () => {
    expect(auditChanges(null, { name: 'Centro', isActive: true })).toHaveLength(2);
    expect(formatAuditValue(true)).toBe('Sí');
    expect(formatAuditValue(null)).toBe('—');
    expect(formatAuditValue({ a: 1 })).toBe('{"a":1}');
  });
});

describe('componentes del dashboard', () => {
  it('un indicador de alerta no depende solo del color', () => {
    render(
      <MemoryRouter>
        <StatTile label="Reclamos vencidos" value={3} tone="alert" to="/panel/reclamos" />
      </MemoryRouter>,
    );
    const link = screen.getByRole('link', { name: /Reclamos vencidos/ });
    expect(link).toHaveAttribute('href', '/panel/reclamos');
    expect(link).toHaveTextContent('!3');
  });

  it('las barras muestran su valor escrito', () => {
    render(
      <BarList
        title="Reclamos por estado"
        items={[
          { key: 'RECIBIDO', label: 'Recibido', value: 4 },
          { key: 'RESUELTO', label: 'Resuelto', value: 0 },
        ]}
      />,
    );
    expect(screen.getByTitle('Recibido: 4')).toHaveTextContent('Recibido4');
    expect(screen.getByTitle('Resuelto: 0')).toHaveTextContent('Resuelto0');
  });
});
