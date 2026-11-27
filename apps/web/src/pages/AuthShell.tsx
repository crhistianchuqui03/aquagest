import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useT } from '../i18n';

/** Marco común de las pantallas de acceso (móvil primero). */
export function AuthShell({
  title,
  intro,
  children,
}: {
  title: string;
  intro?: string;
  children: ReactNode;
}) {
  const t = useT();
  return (
    <main id="contenido" className="mx-auto flex min-h-screen max-w-md flex-col gap-5 p-6">
      <Link to="/" className="text-2xl font-bold text-agua-900">
        {t('app.name')}
      </Link>
      <div>
        <h1 className="text-3xl font-bold text-slate-900">{title}</h1>
        {intro && <p className="mt-1 text-lg text-slate-700">{intro}</p>}
      </div>
      {children}
    </main>
  );
}
