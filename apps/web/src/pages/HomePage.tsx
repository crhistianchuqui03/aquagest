import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { useT } from '../i18n';
import { fetchHealth } from '../lib/api';

const linkButton = 'block rounded-lg px-5 py-3 text-center text-lg font-semibold';

/** Portada para visitantes: acceso a login/registro y estado del sistema. */
export function HomePage() {
  const t = useT();
  const { data, isLoading, isError } = useQuery({ queryKey: ['health'], queryFn: fetchHealth });

  return (
    <main id="contenido" className="mx-auto flex min-h-screen max-w-xl flex-col gap-6 p-6">
      <header>
        <h1 className="text-4xl font-bold text-agua-900">{t('app.name')}</h1>
        <p className="mt-2 text-lg text-slate-700">{t('app.tagline')}</p>
      </header>

      <p className="text-lg">{t('landing.intro')}</p>

      <div className="flex flex-col gap-3">
        <Link to="/login" className={`${linkButton} bg-agua-700 text-white hover:bg-agua-900`}>
          {t('landing.login')}
        </Link>
        <Link
          to="/registro"
          className={`${linkButton} border-2 border-agua-700 text-agua-900 hover:bg-agua-50`}
        >
          {t('landing.register')}
        </Link>
      </div>

      <section aria-live="polite" className="rounded-xl border-2 border-agua-600 bg-agua-50 p-5">
        <h2 className="text-xl font-semibold text-agua-900">{t('landing.status')}</h2>
        {isLoading && <p className="mt-2">{t('landing.checking')}</p>}
        {isError && <p className="mt-2 font-semibold text-red-700">{t('landing.apiDown')}</p>}
        {data && (
          <dl className="mt-2 grid grid-cols-2 gap-1">
            <dt className="font-medium">{t('landing.api')}</dt>
            <dd>{data.status === 'ok' ? t('landing.operational') : t('landing.withErrors')}</dd>
            <dt className="font-medium">{t('landing.database')}</dt>
            <dd>{data.database === 'up' ? t('landing.connected') : t('landing.disconnected')}</dd>
            <dt className="font-medium">{t('landing.postgis')}</dt>
            <dd>{data.postgis ?? '—'}</dd>
          </dl>
        )}
      </section>
    </main>
  );
}
