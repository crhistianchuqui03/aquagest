import { useEffect, useState } from 'react';
import { slotsOverlap, timeToMinutes, type ScheduleItem } from '@aquagest/shared';
import { useT } from '../i18n';
import { Button } from './ui';

const DAYS = [1, 2, 3, 4, 5, 6, 7];

type Draft = Pick<ScheduleItem, 'dayOfWeek' | 'startTime' | 'endTime'>;

export interface ScheduleProblem {
  key: string;
  params?: Record<string, string | number>;
}

/** Valida en el cliente con las mismas reglas que la API. Devuelve el primer error (clave i18n) o null. */
export function scheduleError(items: Draft[]): ScheduleProblem | null {
  for (const item of items) {
    if (!item.startTime || !item.endTime) return { key: 'sectorsAdmin.errIncomplete' };
    if (timeToMinutes(item.startTime) >= timeToMinutes(item.endTime)) {
      return { key: 'sectorsAdmin.errOrder', params: { start: item.startTime, end: item.endTime } };
    }
  }
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      if (slotsOverlap(items[i], items[j])) {
        return { key: 'sectorsAdmin.errOverlap', params: { day: items[i].dayOfWeek } };
      }
    }
  }
  return null;
}

interface ScheduleEditorProps {
  initial: ScheduleItem[];
  saving: boolean;
  onSave: (items: Draft[]) => void;
}

export function ScheduleEditor({ initial, saving, onSave }: ScheduleEditorProps) {
  const t = useT();
  const [items, setItems] = useState<Draft[]>([]);
  const [error, setError] = useState<ScheduleProblem | null>(null);

  useEffect(() => {
    setItems(
      initial.map(({ dayOfWeek, startTime, endTime }) => ({ dayOfWeek, startTime, endTime })),
    );
  }, [initial]);

  const update = (index: number, patch: Partial<Draft>) =>
    setItems((prev) => prev.map((item, i) => (i === index ? { ...item, ...patch } : item)));

  function copyMondayToAll() {
    const monday = items.filter((i) => i.dayOfWeek === 1);
    setItems(DAYS.flatMap((day) => monday.map((m) => ({ ...m, dayOfWeek: day }))));
  }

  function submit() {
    const problem = scheduleError(items);
    setError(problem);
    if (!problem) onSave(items);
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-base text-slate-700">{t('sectorsAdmin.scheduleHelp')}</p>
      <table className="w-full text-left">
        <thead>
          <tr className="border-b-2 border-slate-300">
            <th className="w-40 py-2">{t('schedules.day')}</th>
            <th className="py-2">{t('schedules.turns')}</th>
          </tr>
        </thead>
        <tbody>
          {DAYS.map((day) => (
            <tr key={day} className="border-b border-slate-200 align-top">
              <th scope="row" className="py-2 font-semibold">
                {t(`days.${day}`)}
              </th>
              <td className="flex flex-col gap-2 py-2">
                {items.map((item, index) =>
                  item.dayOfWeek !== day ? null : (
                    <div key={index} className="flex flex-wrap items-center gap-2">
                      <label className="sr-only" htmlFor={`start-${index}`}>
                        {t('sectorsAdmin.start')}
                      </label>
                      <input
                        id={`start-${index}`}
                        type="time"
                        className="rounded border-2 border-slate-400 p-1"
                        value={item.startTime}
                        onChange={(e) => update(index, { startTime: e.target.value })}
                      />
                      <span aria-hidden>–</span>
                      <label className="sr-only" htmlFor={`end-${index}`}>
                        {t('sectorsAdmin.end')}
                      </label>
                      <input
                        id={`end-${index}`}
                        type="time"
                        className="rounded border-2 border-slate-400 p-1"
                        value={item.endTime}
                        onChange={(e) => update(index, { endTime: e.target.value })}
                      />
                      <button
                        type="button"
                        className="font-semibold text-red-800 underline"
                        onClick={() => setItems((prev) => prev.filter((_, i) => i !== index))}
                      >
                        {t('sectorsAdmin.removeTurn')}
                      </button>
                    </div>
                  ),
                )}
                <button
                  type="button"
                  className="self-start font-semibold text-agua-700 underline"
                  onClick={() =>
                    setItems((prev) => [
                      ...prev,
                      { dayOfWeek: day, startTime: '06:00', endTime: '09:00' },
                    ])
                  }
                >
                  + {t('sectorsAdmin.addTurn')}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {error && (
        <p role="alert" className="font-semibold text-red-700">
          {t(error.key, {
            ...error.params,
            ...(error.params?.day ? { day: t(`days.${error.params.day}`).toLowerCase() } : {}),
          })}
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        <Button type="button" variant="secondary" onClick={copyMondayToAll}>
          {t('sectorsAdmin.copyToAll')}
        </Button>
        <Button type="button" disabled={saving} onClick={submit}>
          {t('sectorsAdmin.saveSchedule')}
        </Button>
      </div>
    </div>
  );
}
