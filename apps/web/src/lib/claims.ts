import { useQuery } from '@tanstack/react-query';
import type {
  ClaimDetail,
  ClaimStatus,
  ClaimSummary,
  StaffOption,
  SupplySummary,
} from '@aquagest/shared';
import type { Translate } from '../i18n';
import { apiFetch } from './api';
import { formatDateInline } from './format';

export const CLAIM_BADGE: Record<ClaimStatus, string> = {
  RECIBIDO: 'bg-slate-200 text-slate-900',
  EN_REVISION: 'bg-sky-100 text-sky-950',
  EN_ATENCION: 'bg-amber-100 text-amber-950',
  RESUELTO: 'bg-green-100 text-green-950',
  RECHAZADO: 'bg-slate-100 text-slate-700',
};

export type DeadlineTone = 'ok' | 'soon' | 'overdue' | 'closed';

/** Texto y tono del plazo de un reclamo. */
export function deadlineInfo(
  claim: Pick<ClaimSummary, 'businessDaysLeft' | 'dueDate'> & { respondedAt?: string | null },
  t: Translate,
): { text: string; tone: DeadlineTone } {
  const left = claim.businessDaysLeft;
  if (left === null) {
    return {
      text: claim.respondedAt
        ? t('deadline.answered', { date: formatDateInline(claim.respondedAt) })
        : t('claimsAdmin.closed'),
      tone: 'closed',
    };
  }
  if (left < 0) {
    return {
      text: left === -1 ? t('deadline.overdueOne') : t('deadline.overdue', { n: -left }),
      tone: 'overdue',
    };
  }
  if (left === 0) return { text: t('deadline.today'), tone: 'soon' };
  if (left === 1) return { text: t('deadline.leftOne'), tone: 'soon' };
  return { text: t('deadline.left', { n: left }), tone: left <= 3 ? 'soon' : 'ok' };
}

export const DEADLINE_TEXT: Record<DeadlineTone, string> = {
  ok: 'text-agua-900',
  soon: 'text-amber-800',
  overdue: 'text-red-800',
  closed: 'text-green-800',
};

export const DEADLINE_BOX: Record<DeadlineTone, string> = {
  ok: 'border-agua-600 bg-agua-50 text-agua-900',
  soon: 'border-amber-600 bg-amber-50 text-amber-900',
  overdue: 'border-red-700 bg-red-50 text-red-900',
  closed: 'border-green-700 bg-green-50 text-green-900',
};

export const useClaim = (id: string | null | undefined) =>
  useQuery({
    queryKey: ['claims', 'detail', id],
    queryFn: () => apiFetch<ClaimDetail>(`/claims/${id}`),
    enabled: Boolean(id),
  });

export const useMySupplies = () =>
  useQuery({
    queryKey: ['supplies', 'mine'],
    queryFn: () => apiFetch<SupplySummary[]>('/supplies/mine'),
  });

export const useStaffOptions = (enabled: boolean) =>
  useQuery({
    queryKey: ['users', 'staff-options'],
    queryFn: () => apiFetch<StaffOption[]>('/users/staff-options'),
    enabled,
    staleTime: 5 * 60_000,
  });
