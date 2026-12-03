import type { ClaimHistoryItem, ClaimStatus, ClaimSummary } from '@aquagest/shared';
import { useT } from '../i18n';
import { CLAIM_BADGE, DEADLINE_BOX, DEADLINE_TEXT, deadlineInfo } from '../lib/claims';
import { formatDateInline, formatDateTime } from '../lib/format';
import { cx } from './ui';

export function ClaimStatusBadge({ status }: { status: ClaimStatus }) {
  const t = useT();
  return (
    <span
      className={cx(
        'whitespace-nowrap rounded px-2 py-1 text-sm font-semibold',
        CLAIM_BADGE[status],
      )}
    >
      {t(`claimStatus.${status}`)}
    </span>
  );
}

/** Plazo en una línea (listas y tablas). */
export function DeadlineText({ claim }: { claim: ClaimSummary & { respondedAt?: string | null } }) {
  const t = useT();
  const { text, tone } = deadlineInfo(claim, t);
  return <span className={cx('font-semibold', DEADLINE_TEXT[tone])}>{text}</span>;
}

/** Recuadro grande del plazo (detalle). */
export function DeadlineBox({ claim }: { claim: ClaimSummary & { respondedAt?: string | null } }) {
  const t = useT();
  const { text, tone } = deadlineInfo(claim, t);
  return (
    <section
      aria-live="polite"
      className={cx('flex flex-col gap-1 rounded-xl border-2 p-4', DEADLINE_BOX[tone])}
    >
      <span className="text-sm font-semibold">{t('deadline.title')}</span>
      <span className="text-2xl font-bold">{text}</span>
      {tone !== 'closed' && (
        <span className="text-base">
          {t('deadline.dueOn', { date: formatDateInline(claim.dueDate) })}
        </span>
      )}
    </section>
  );
}

export function ClaimTimeline({
  history,
  asStaff = false,
}: {
  history: ClaimHistoryItem[];
  asStaff?: boolean;
}) {
  const t = useT();
  return (
    <ol className="flex flex-col">
      {history.map((h, i) => {
        const last = i === history.length - 1;
        return (
          <li key={h.id} className="flex gap-3">
            <div className="flex flex-col items-center">
              <span
                aria-hidden="true"
                className={cx(
                  'mt-1 h-4 w-4 shrink-0 rounded-full',
                  h.isInternal
                    ? 'border-2 border-slate-400 bg-white'
                    : last
                      ? 'bg-agua-700'
                      : 'bg-green-700',
                )}
              />
              {!last && <span aria-hidden="true" className="w-0.5 flex-1 bg-slate-300" />}
            </div>
            <div className="flex flex-col gap-0.5 pb-4">
              <span className="font-semibold">
                {h.isInternal ? t('incidentsAdmin.internalTag') : t(`claimStatus.${h.toStatus}`)}
                {asStaff && h.changedBy && (
                  <span className="font-normal text-slate-600">
                    {' '}
                    · {t('incidentsAdmin.by', { name: h.changedBy })}
                  </span>
                )}
              </span>
              {h.comment && <span className="text-base text-slate-800">{h.comment}</span>}
              <span className="text-sm text-slate-600">{formatDateTime(h.createdAt)}</span>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
