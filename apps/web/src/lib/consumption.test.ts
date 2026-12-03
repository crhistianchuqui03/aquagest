import { analyzeReading } from '@aquagest/shared';
import { translate } from '../i18n';

const history = [
  { readingDate: '2026-09-02', value: 1275 },
  { readingDate: '2026-10-02', value: 1290 },
  { readingDate: '2026-11-02', value: 1306 },
];

describe('vista previa de la lectura (mismo cálculo que la API)', () => {
  it('muestra el consumo normal mientras el ciudadano escribe', () => {
    const a = analyzeReading(history, { readingDate: '2026-12-02', value: 1321 }, 40);
    expect(
      translate('es', `consumption.preview.${a.status}`, {
        consumption: a.consumption ?? 0,
        monthly: a.monthly ?? 0,
        deviation: Math.round(a.deviationPercent ?? 0),
        prev: a.previous?.value ?? 0,
      }),
    ).toBe('Consumo del periodo: 15 m³ (15 m³ al mes), dentro de lo habitual.');
  });

  it('avisa antes de enviar una lectura menor a la anterior', () => {
    const a = analyzeReading(history, { readingDate: '2026-12-02', value: 1200 }, 40);
    expect(
      translate('es', `consumption.preview.${a.status}`, { prev: a.previous?.value ?? 0 }),
    ).toBe('La lectura es menor que la anterior (1306 m³). Revisa los números.');
  });

  it('anticipa el consumo anómalo con el porcentaje', () => {
    const a = analyzeReading(history, { readingDate: '2026-12-02', value: 1340 }, 40);
    expect(a.status).toBe('ANOMALOUS');
    expect(
      translate('es', `consumption.preview.${a.status}`, {
        consumption: a.consumption ?? 0,
        monthly: a.monthly ?? 0,
        deviation: Math.round(a.deviationPercent ?? 0),
      }),
    ).toMatch(/^Consumo del periodo: 34 m³ \(34 m³ al mes\), \d+% más que tu promedio\.$/);
  });
});
