import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import type { NotificationItem, Paginated } from '@aquagest/shared';
import { Alert, Button, cx } from '../../components/ui';
import { useT } from '../../i18n';
import { apiFetch } from '../../lib/api';
import { errorMessage } from '../../lib/errors';
import { formatDateTime } from '../../lib/format';
import { disablePush, enablePush, getPushState, type PushState } from '../../lib/push';

export function NotificationsPage() {
  const t = useT();
  const queryClient = useQueryClient();
  const list = useQuery({
    queryKey: ['notifications', 'list'],
    queryFn: () => apiFetch<Paginated<NotificationItem>>('/notifications?pageSize=50'),
  });

  const markAll = useMutation({
    mutationFn: () => apiFetch<void>('/notifications/read-all', { method: 'POST' }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });

  const hasUnread = list.data?.items.some((n) => !n.readAt);

  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-3xl font-bold">{t('notifications.title')}</h1>
      <PushSettings />

      {hasUnread && (
        <Button variant="secondary" disabled={markAll.isPending} onClick={() => markAll.mutate()}>
          {t('notifications.markAllRead')}
        </Button>
      )}

      {list.isError && <Alert>{errorMessage(list.error, t)}</Alert>}
      {list.data?.items.length === 0 && <p className="text-lg">{t('notifications.empty')}</p>}
      <ul className="flex flex-col gap-3">
        {list.data?.items.map((n) => (
          <li
            key={n.id}
            className={cx(
              'rounded-xl border-2 p-4',
              n.readAt ? 'border-slate-300' : 'border-agua-600 bg-agua-50',
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <h2 className="text-lg font-bold">{n.title}</h2>
              {!n.readAt && (
                <span className="rounded bg-agua-700 px-2 py-0.5 text-sm font-semibold text-white">
                  {t('notifications.unread')}
                </span>
              )}
            </div>
            <p className="mt-1 text-lg">{n.body}</p>
            <div className="mt-2 flex items-center justify-between text-base text-slate-600">
              <span>{formatDateTime(n.createdAt)}</span>
              {n.url && (
                <Link to={n.url} className="font-semibold text-agua-700 underline">
                  {t('notifications.open')}
                </Link>
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Activar/desactivar Web Push en este dispositivo. */
function PushSettings() {
  const t = useT();
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'error' | 'success'; text: string } | null>(
    null,
  );

  useEffect(() => {
    void getPushState().then(setState);
  }, []);

  async function run(action: () => Promise<PushState>) {
    setBusy(true);
    setFeedback(null);
    try {
      setState(await action());
    } catch (error) {
      setFeedback({ kind: 'error', text: errorMessage(error, t) });
    } finally {
      setBusy(false);
    }
  }

  async function sendTest() {
    setBusy(true);
    try {
      await apiFetch('/notifications/push/test', { method: 'POST' });
      setFeedback({ kind: 'success', text: t('notifications.push.testSent') });
    } catch (error) {
      setFeedback({ kind: 'error', text: errorMessage(error, t) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="flex flex-col gap-3 rounded-xl border-2 border-agua-600 p-4">
      <h2 className="text-lg font-semibold">{t('notifications.push.title')}</h2>
      <p>{t('notifications.push.description')}</p>
      {feedback && <Alert kind={feedback.kind}>{feedback.text}</Alert>}
      {state === 'unsupported' && (
        <p className="font-semibold">{t('notifications.push.unsupported')}</p>
      )}
      {state === 'denied' && (
        <p className="font-semibold text-red-800">{t('notifications.push.denied')}</p>
      )}
      {state === 'subscribed' && (
        <>
          <p className="font-semibold text-green-800">{t('notifications.push.enabled')}</p>
          <div className="flex flex-wrap gap-3">
            <Button variant="secondary" disabled={busy} onClick={() => void sendTest()}>
              {t('notifications.push.test')}
            </Button>
            <Button variant="danger" disabled={busy} onClick={() => void run(disablePush)}>
              {t('notifications.push.disable')}
            </Button>
          </div>
        </>
      )}
      {state === 'unsubscribed' && (
        <Button disabled={busy} onClick={() => void run(enablePush)}>
          {busy ? t('notifications.push.working') : t('notifications.push.enable')}
        </Button>
      )}
    </section>
  );
}
