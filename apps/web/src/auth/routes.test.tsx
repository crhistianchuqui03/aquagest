import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { RoleName } from '@aquagest/shared';
import { AuthContext, type AuthContextValue } from './AuthProvider';
import { ProtectedRoute, homeFor } from './routes';

function renderAt(path: string, auth: Partial<AuthContextValue>) {
  const value: AuthContextValue = {
    status: 'anonymous',
    user: null,
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
    updateProfile: vi.fn(),
    ...auth,
  };
  return render(
    <AuthContext.Provider value={value}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/login" element={<p>pantalla de login</p>} />
          <Route path="/app" element={<p>app ciudadana</p>} />
          <Route
            path="/panel"
            element={
              <ProtectedRoute roles={['OPERADOR', 'SUPERVISOR', 'ADMIN']}>
                <p>panel</p>
              </ProtectedRoute>
            }
          />
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  );
}

const userWith = (role: RoleName) => ({
  id: 'u-1',
  dni: '70000001',
  firstName: 'Ana',
  lastName: 'Quispe',
  email: 'ana@example.com',
  phone: '951000001',
  role,
  sectorId: null,
});

describe('ProtectedRoute', () => {
  it('envía a los visitantes al login', () => {
    renderAt('/panel', {});
    expect(screen.getByText('pantalla de login')).toBeInTheDocument();
  });

  it('muestra un aviso mientras se verifica la sesión', () => {
    renderAt('/panel', { status: 'loading' });
    expect(screen.getByRole('status')).toHaveTextContent('Verificando tu sesión');
  });

  it('redirige a un ciudadano que intenta entrar al panel', () => {
    renderAt('/panel', { status: 'authenticated', user: userWith('CIUDADANO') });
    expect(screen.getByText('app ciudadana')).toBeInTheDocument();
  });

  it('deja pasar al personal autorizado', () => {
    renderAt('/panel', { status: 'authenticated', user: userWith('OPERADOR') });
    expect(screen.getByText('panel')).toBeInTheDocument();
  });
});

describe('homeFor', () => {
  it('lleva a cada rol a su área', () => {
    expect(homeFor('CIUDADANO')).toBe('/app');
    expect(homeFor('OPERADOR')).toBe('/panel');
    expect(homeFor('ADMIN')).toBe('/panel');
  });
});
