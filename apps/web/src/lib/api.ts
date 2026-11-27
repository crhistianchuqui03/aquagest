import type { HealthStatus } from '@aquagest/shared';

const API_URL = import.meta.env.VITE_API_URL ?? '/api';

/** Cliente HTTP mínimo; en la Fase 1 añadirá el token JWT y el refresh. */
export async function apiGet<T>(path: string): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, { headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error(`Error ${response.status} al consultar ${path}`);
  return (await response.json()) as T;
}

export const fetchHealth = () => apiGet<HealthStatus>('/health');
