import { useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { Crew } from '@aquagest/shared';
import { Alert, Button, TextField } from '../../components/ui';
import { useT } from '../../i18n';
import { apiFetch } from '../../lib/api';
import { errorMessage } from '../../lib/errors';
import { useCrews } from '../../lib/incidents';

const empty = { name: '', leaderName: '', phone: '' };

/** Cuadrillas de campo: alta, activación y carga de trabajo (SUPERVISOR, ADMIN). */
export function CrewsPage() {
  const t = useT();
  const queryClient = useQueryClient();
  const crews = useCrews();
  const [form, setForm] = useState(empty);
  const [feedback, setFeedback] = useState<{ kind: 'error' | 'success'; text: string } | null>(
    null,
  );

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['crews'] });
  const create = useMutation({
    mutationFn: () =>
      apiFetch<Crew>('/crews', {
        method: 'POST',
        body: {
          name: form.name.trim(),
          ...(form.leaderName.trim() ? { leaderName: form.leaderName.trim() } : {}),
          ...(form.phone.trim() ? { phone: form.phone.trim() } : {}),
        },
      }),
    onSuccess: () => {
      setForm(empty);
      setFeedback({ kind: 'success', text: t('crews.created') });
      void refresh();
    },
    onError: (e) => setFeedback({ kind: 'error', text: errorMessage(e, t) }),
  });
  const toggle = useMutation({
    mutationFn: (crew: Crew) =>
      apiFetch<Crew>(`/crews/${crew.id}`, { method: 'PATCH', body: { isActive: !crew.isActive } }),
    onSuccess: () => {
      setFeedback({ kind: 'success', text: t('crews.updated') });
      void refresh();
    },
    onError: (e) => setFeedback({ kind: 'error', text: errorMessage(e, t) }),
  });

  const set = (field: keyof typeof empty) => (e: { target: { value: string } }) =>
    setForm((prev) => ({ ...prev, [field]: e.target.value }));

  return (
    <div className="flex max-w-4xl flex-col gap-5">
      <h1 className="text-3xl font-bold">{t('crews.title')}</h1>
      {feedback && <Alert kind={feedback.kind}>{feedback.text}</Alert>}

      <form
        className="grid gap-4 rounded-xl border-2 border-agua-600 p-4 md:grid-cols-3"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          create.mutate();
        }}
      >
        <h2 className="text-xl font-semibold md:col-span-3">{t('crews.new')}</h2>
        <TextField
          label={t('crews.name')}
          required
          minLength={2}
          value={form.name}
          onChange={set('name')}
        />
        <TextField
          label={t('crews.leader')}
          optionalLabel={t('common.optional')}
          value={form.leaderName}
          onChange={set('leaderName')}
        />
        <TextField
          label={t('crews.phone')}
          optionalLabel={t('common.optional')}
          maxLength={9}
          value={form.phone}
          onChange={set('phone')}
        />
        <Button
          type="submit"
          className="justify-self-start md:col-span-3"
          disabled={create.isPending || form.name.trim().length < 2}
        >
          {t('common.create')}
        </Button>
      </form>

      <div className="overflow-x-auto rounded-lg border-2 border-slate-200">
        <table className="w-full text-left">
          <caption className="sr-only">{t('crews.title')}</caption>
          <thead className="bg-slate-100">
            <tr>
              <th className="p-3">{t('crews.name')}</th>
              <th className="p-3">{t('crews.leader')}</th>
              <th className="p-3">{t('crews.phone')}</th>
              <th className="p-3">{t('crews.openIncidents')}</th>
              <th className="p-3">{t('users.status')}</th>
            </tr>
          </thead>
          <tbody>
            {crews.data?.map((c) => (
              <tr key={c.id} className="border-t border-slate-200">
                <td className="p-3 font-semibold">{c.name}</td>
                <td className="p-3">{c.leaderName ?? '—'}</td>
                <td className="p-3">{c.phone ?? '—'}</td>
                <td className="p-3">{c.openIncidents}</td>
                <td className="p-3">
                  <span className={c.isActive ? 'text-green-800' : 'text-red-800'}>
                    {c.isActive ? t('crews.active') : t('crews.inactive')}
                  </span>{' '}
                  <button
                    type="button"
                    className="ml-2 font-semibold text-agua-700 underline disabled:opacity-50"
                    disabled={toggle.isPending}
                    onClick={() => toggle.mutate(c)}
                  >
                    {c.isActive ? t('crews.deactivate') : t('crews.activate')}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
