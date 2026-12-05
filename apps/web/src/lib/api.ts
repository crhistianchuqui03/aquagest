import type { AuthSession, HealthStatus } from '@aquagest/shared';

const API_URL = import.meta.env.VITE_API_URL ?? '/api';

/** Marca no sensible: indica que hay una cookie de sesión que vale la pena renovar. */
const SESSION_FLAG = 'aquagest_has_session';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly details: string[] = [],
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

// El access token vive solo en memoria: no es accesible tras recargar ni
// desde otras pestañas, lo que reduce el impacto de un XSS.
let accessToken: string | null = null;
let sessionListener: (session: AuthSession | null) => void = () => undefined;
let refreshing: Promise<AuthSession | null> | null = null;

export function setSessionListener(listener: (session: AuthSession | null) => void): void {
  sessionListener = listener;
}

export function applySession(session: AuthSession | null): void {
  accessToken = session?.accessToken ?? null;
  try {
    if (session) localStorage.setItem(SESSION_FLAG, '1');
    else localStorage.removeItem(SESSION_FLAG);
  } catch {
    // Almacenamiento bloqueado: se intentará renovar igualmente.
  }
  sessionListener(session);
}

export function hasStoredSession(): boolean {
  try {
    return localStorage.getItem(SESSION_FLAG) === '1';
  } catch {
    return true;
  }
}

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function postRefresh(): Promise<Response> {
  return fetch(`${API_URL}/auth/refresh`, { method: 'POST', credentials: 'same-origin' });
}

/**
 * Renueva la sesión con la cookie de refresh. Las llamadas simultáneas
 * comparten una sola petición. Si responde 401 se reintenta una vez: otra
 * pestaña pudo haber rotado la cookie un instante antes.
 */
export function refreshSession(): Promise<AuthSession | null> {
  refreshing ??= (async () => {
    try {
      let response = await postRefresh();
      if (response.status === 401) {
        await delay(400);
        response = await postRefresh();
      }
      const session = response.ok ? ((await response.json()) as AuthSession) : null;
      applySession(session);
      return session;
    } catch {
      // Sin red: se conserva el estado actual para no cerrar la sesión offline.
      return null;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  /** JSON, o FormData para subir archivos (el navegador pone el Content-Type). */
  body?: unknown;
  signal?: AbortSignal;
}

export async function apiFetch<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const response = await sendWithRefresh(path, options, 'application/json');
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

/** Descarga un archivo protegido (p. ej. una foto) con el token de sesión. */
export async function apiFetchBlob(path: string, signal?: AbortSignal): Promise<Blob> {
  const response = await sendWithRefresh(path, { signal }, 'image/*');
  return response.blob();
}

/** Descarga un archivo generado por la API (p. ej. CSV) con sus cabeceras. */
export async function apiFetchFile(
  path: string,
  accept = 'text/csv',
): Promise<{ blob: Blob; headers: Headers }> {
  const response = await sendWithRefresh(path, {}, accept);
  return { blob: await response.blob(), headers: response.headers };
}

async function sendWithRefresh(
  path: string,
  options: RequestOptions,
  accept: string,
): Promise<Response> {
  const isForm = options.body instanceof FormData;
  const send = () =>
    fetch(`${API_URL}${path}`, {
      method: options.method ?? 'GET',
      credentials: 'same-origin',
      signal: options.signal,
      headers: {
        Accept: accept,
        ...(options.body !== undefined && !isForm ? { 'Content-Type': 'application/json' } : {}),
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      body:
        options.body === undefined
          ? undefined
          : isForm
            ? (options.body as FormData)
            : JSON.stringify(options.body),
    });

  let response: Response;
  try {
    response = await send();
    // Access token vencido: se renueva una vez y se repite la petición.
    if (response.status === 401 && accessToken && !path.startsWith('/auth/')) {
      const session = await refreshSession();
      if (session) response = await send();
    }
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiError(0, 'network');
  }

  if (!response.ok) throw await toApiError(response);
  return response;
}

async function toApiError(response: Response): Promise<ApiError> {
  try {
    const body = (await response.json()) as { message?: string | string[] };
    const messages = Array.isArray(body.message)
      ? body.message
      : body.message
        ? [body.message]
        : [];
    return new ApiError(response.status, messages[0] ?? response.statusText, messages);
  } catch {
    return new ApiError(response.status, response.statusText);
  }
}

export const fetchHealth = () => apiFetch<HealthStatus>('/health');
