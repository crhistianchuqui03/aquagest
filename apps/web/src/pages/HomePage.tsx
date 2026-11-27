import { useQuery } from '@tanstack/react-query';
import { fetchHealth } from '../lib/api';

/** Pantalla inicial de la Fase 0: muestra el estado del sistema. */
export function HomePage() {
  const { data, isLoading, isError } = useQuery({ queryKey: ['health'], queryFn: fetchHealth });

  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col gap-6 p-6">
      <header>
        <h1 className="text-4xl font-bold text-agua-900">AquaGest</h1>
        <p className="mt-2 text-lg text-slate-700">
          Gestión del servicio de agua — EPS SEDA Juliaca
        </p>
      </header>

      <section aria-live="polite" className="rounded-xl border-2 border-agua-600 bg-agua-50 p-5">
        <h2 className="text-xl font-semibold text-agua-900">Estado del sistema</h2>
        {isLoading && <p className="mt-2">Consultando…</p>}
        {isError && <p className="mt-2 font-semibold text-red-700">La API no responde.</p>}
        {data && (
          <dl className="mt-2 grid grid-cols-2 gap-1">
            <dt className="font-medium">API</dt>
            <dd>{data.status === 'ok' ? 'Operativa' : 'Con errores'}</dd>
            <dt className="font-medium">Base de datos</dt>
            <dd>{data.database === 'up' ? 'Conectada' : 'Sin conexión'}</dd>
            <dt className="font-medium">PostGIS</dt>
            <dd>{data.postgis ?? '—'}</dd>
          </dl>
        )}
      </section>

      <p className="text-slate-700">
        Documentación de la API:{' '}
        <a className="font-semibold text-agua-700 underline" href="/api/docs">
          /api/docs
        </a>
      </p>
    </main>
  );
}
