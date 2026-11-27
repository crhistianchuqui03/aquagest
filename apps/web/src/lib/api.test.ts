import type { MockInstance } from 'vitest';
import type { AuthSession } from '@aquagest/shared';
import { ApiError, apiFetch, applySession, refreshSession } from './api';

const headersOf = (call: unknown[]) => (call[1] as RequestInit).headers as Record<string, string>;

const session = (token: string): AuthSession => ({
  accessToken: token,
  expiresIn: 900,
  user: {
    id: 'u-1',
    dni: '70000004',
    firstName: 'Luis',
    lastName: 'Mamani',
    email: 'luis@example.com',
    phone: '951000004',
    role: 'CIUDADANO',
    sectorId: null,
  },
});

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe('apiFetch', () => {
  let fetchMock: MockInstance<typeof fetch>;

  beforeEach(() => {
    fetchMock = vi.spyOn(globalThis, 'fetch');
    applySession(session('viejo'));
  });

  afterEach(() => {
    vi.restoreAllMocks();
    applySession(null);
  });

  it('envía el access token en la cabecera Authorization', async () => {
    fetchMock.mockResolvedValue(json({ ok: true }));
    await apiFetch('/users');
    expect(headersOf(fetchMock.mock.calls[0]).Authorization).toBe('Bearer viejo');
  });

  it('ante un 401 renueva la sesión y repite la petición con el token nuevo', async () => {
    fetchMock
      .mockResolvedValueOnce(json({ message: 'Sesión expirada' }, 401))
      .mockResolvedValueOnce(json(session('nuevo')))
      .mockResolvedValueOnce(json({ items: [] }));

    await expect(apiFetch('/users')).resolves.toEqual({ items: [] });

    expect(fetchMock.mock.calls[1][0]).toBe('/api/auth/refresh');
    expect(headersOf(fetchMock.mock.calls[2]).Authorization).toBe('Bearer nuevo');
  });

  it('comparte una sola renovación entre peticiones simultáneas', async () => {
    let release: (r: Response) => void = () => undefined;
    fetchMock.mockImplementation((url) =>
      url === '/api/auth/refresh'
        ? new Promise<Response>((resolve) => (release = resolve))
        : Promise.resolve(json({})),
    );

    const first = refreshSession();
    const second = refreshSession();
    release(json(session('nuevo')));

    await Promise.all([first, second]);
    const refreshCalls = fetchMock.mock.calls.filter(([url]) => url === '/api/auth/refresh');
    expect(refreshCalls).toHaveLength(1);
  });

  it('convierte los errores de validación de la API en ApiError', async () => {
    fetchMock.mockResolvedValue(json({ message: ['El DNI debe tener 8 dígitos'] }, 400));

    const error = await apiFetch('/auth/register', { method: 'POST', body: {} }).catch((e) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 400, message: 'El DNI debe tener 8 dígitos' });
  });

  it('marca los fallos de red con estado 0', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(apiFetch('/health')).rejects.toMatchObject({ status: 0 });
  });
});
