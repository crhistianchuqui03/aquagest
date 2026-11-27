import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { HomePage } from './HomePage';

function renderWithClient() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('HomePage', () => {
  afterEach(() => vi.restoreAllMocks());

  it('muestra el estado del sistema y los accesos', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({ status: 'ok', database: 'up', postgis: '3.4.3', timestamp: '' }),
        {
          status: 200,
        },
      ),
    );

    renderWithClient();

    expect(await screen.findByText('Operativa')).toBeInTheDocument();
    expect(screen.getByText('3.4.3')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Iniciar sesión' })).toHaveAttribute('href', '/login');
    expect(screen.getByRole('link', { name: 'Crear cuenta' })).toHaveAttribute('href', '/registro');
  });

  it('avisa cuando la API no responde', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('', { status: 503 }));

    renderWithClient();

    expect(await screen.findByText('La API no responde.')).toBeInTheDocument();
  });
});
