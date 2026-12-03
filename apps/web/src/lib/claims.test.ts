import { translate } from '../i18n';
import { deadlineInfo } from './claims';

const t = (key: string, params?: Record<string, string | number>) => translate('es', key, params);
const due = '2026-12-31T04:59:59.000Z';

describe('deadlineInfo', () => {
  it('muestra los días hábiles que quedan', () => {
    expect(deadlineInfo({ businessDaysLeft: 9, dueDate: due }, t)).toEqual({
      text: 'Quedan 9 días hábiles',
      tone: 'ok',
    });
  });

  it('avisa cuando queda poco o vence hoy', () => {
    expect(deadlineInfo({ businessDaysLeft: 1, dueDate: due }, t)).toEqual({
      text: 'Queda 1 día hábil',
      tone: 'soon',
    });
    expect(deadlineInfo({ businessDaysLeft: 0, dueDate: due }, t)).toEqual({
      text: 'Vence hoy',
      tone: 'soon',
    });
  });

  it('marca los vencidos con los días de retraso', () => {
    expect(deadlineInfo({ businessDaysLeft: -3, dueDate: due }, t)).toEqual({
      text: 'Vencido hace 3 días hábiles',
      tone: 'overdue',
    });
    expect(deadlineInfo({ businessDaysLeft: -1, dueDate: due }, t).text).toBe(
      'Vencido hace 1 día hábil',
    );
  });

  it('en un reclamo cerrado muestra la fecha de respuesta', () => {
    const info = deadlineInfo(
      { businessDaysLeft: null, dueDate: due, respondedAt: '2026-12-10T15:00:00Z' },
      t,
    );
    expect(info.tone).toBe('closed');
    expect(info.text).toMatch(/^Respondido el jueves 10 de diciembre$/);
  });
});
