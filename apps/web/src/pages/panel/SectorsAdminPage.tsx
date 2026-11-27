import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import type { Paginated, SectorDetail } from '@aquagest/shared';
import { useAuth } from '../../auth/AuthProvider';
import { Alert } from '../../components/ui';
import { useT } from '../../i18n';
import { apiFetch } from '../../lib/api';
import { errorMessage } from '../../lib/errors';

const linkButton =
  'rounded-lg bg-agua-700 px-5 py-3 text-lg font-semibold text-white hover:bg-agua-900';

/** Listado de sectores (todo el personal); crear y editar datos solo ADMIN. */
export function SectorsAdminPage() {
  const t = useT();
  const { user } = useAuth();
  const sectors = useQuery({
    queryKey: ['sectors', 'admin-list'],
    queryFn: () => apiFetch<Paginated<SectorDetail>>('/sectors?includeInactive=true&pageSize=100'),
  });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold">{t('sectorsAdmin.title')}</h1>
        {user?.role === 'ADMIN' && (
          <Link to="/panel/sectores/nuevo" className={linkButton}>
            {t('sectorsAdmin.new')}
          </Link>
        )}
      </div>
      {sectors.isError && <Alert>{errorMessage(sectors.error, t)}</Alert>}
      <div className="overflow-x-auto rounded-lg border-2 border-slate-200">
        <table className="w-full text-left text-base">
          <caption className="sr-only">{t('sectorsAdmin.title')}</caption>
          <thead className="bg-slate-100">
            <tr>
              <th className="p-3">{t('sectorsAdmin.code')}</th>
              <th className="p-3">{t('sectorsAdmin.name')}</th>
              <th className="p-3">{t('users.status')}</th>
              <th className="p-3">{t('sectorsAdmin.turnsPerWeek')}</th>
              <th className="p-3">{t('sectorsAdmin.hasBoundary')}</th>
              <th className="p-3">{t('common.actions')}</th>
            </tr>
          </thead>
          <tbody>
            {sectors.data?.items.map((s) => (
              <tr key={s.id} className="border-t border-slate-200">
                <td className="p-3 font-mono">{s.code}</td>
                <td className="p-3 font-semibold">{s.name}</td>
                <td className="p-3">
                  <span className={s.isActive ? 'text-green-800' : 'text-red-800'}>
                    {s.isActive ? t('sectorsAdmin.active') : t('sectorsAdmin.inactive')}
                  </span>
                </td>
                <td className="p-3">{s.schedules.length}</td>
                <td className="p-3">{s.boundary ? '✓' : t('sectorsAdmin.noBoundary')}</td>
                <td className="p-3">
                  <Link
                    to={`/panel/sectores/${s.id}`}
                    className="font-semibold text-agua-700 underline"
                  >
                    {t('common.edit')}
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
