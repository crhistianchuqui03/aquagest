import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { HomePage } from './HomePage';

function renderWithClient() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <HomePage />
    </QueryClientProvider>,
  );
}

describe('HomePage', () => {
  afterEach(() => vi.restoreAllMocks());

  it('muestra el estado del sistema cuando la API responde', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({ status: 'ok', database: 'up', postgis: '3.4.3', timestamp: '' }),
        { status: 200 },
      ),
    );

    renderWithClient();

    expect(await screen.findByText('Operativa')).toBeInTheDocument();
    expect(screen.getByText('Conectada')).toBeInTheDocument();
    expect(screen.getByText('3.4.3')).toBeInTheDocument();
  });

  it('avisa cuando la API no responde', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('', { status: 503 }));

    renderWithClient();

    expect(await screen.findByText('La API no responde.')).toBeInTheDocument();
  });
});
