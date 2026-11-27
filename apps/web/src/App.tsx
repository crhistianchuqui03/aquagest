import { Navigate, Route, Routes } from 'react-router-dom';
import { STAFF_ROLES } from '@aquagest/shared';
import { ProtectedRoute, PublicOnlyRoute } from './auth/routes';
import { CitizenLayout, PanelLayout } from './components/layouts';
import { CitizenHomePage } from './pages/citizen/CitizenHomePage';
import { NotificationsPage } from './pages/citizen/NotificationsPage';
import { OutagesPage } from './pages/citizen/OutagesPage';
import { SchedulesPage } from './pages/citizen/SchedulesPage';
import { HomePage } from './pages/HomePage';
import { LoginPage } from './pages/LoginPage';
import { OutagesAdminPage } from './pages/panel/OutagesAdminPage';
import { PanelHomePage } from './pages/panel/PanelHomePage';
import { SectorEditorPage } from './pages/panel/SectorEditorPage';
import { SectorsAdminPage } from './pages/panel/SectorsAdminPage';
import { UsersPage } from './pages/panel/UsersPage';
import { PrivacyPage } from './pages/PrivacyPage';
import { RegisterPage } from './pages/RegisterPage';

/**
 * Rutas separadas por rol:
 *  - /app/*    → App ciudadana (móvil primero), solo CIUDADANO
 *  - /panel/*  → Panel de operaciones, OPERADOR / SUPERVISOR / ADMIN
 */
export function App() {
  return (
    <Routes>
      <Route
        path="/"
        element={
          <PublicOnlyRoute>
            <HomePage />
          </PublicOnlyRoute>
        }
      />
      <Route
        path="/login"
        element={
          <PublicOnlyRoute>
            <LoginPage />
          </PublicOnlyRoute>
        }
      />
      <Route
        path="/registro"
        element={
          <PublicOnlyRoute>
            <RegisterPage />
          </PublicOnlyRoute>
        }
      />
      <Route path="/privacidad" element={<PrivacyPage />} />

      <Route
        path="/app"
        element={
          <ProtectedRoute roles={['CIUDADANO']}>
            <CitizenLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<CitizenHomePage />} />
        <Route path="horarios" element={<SchedulesPage />} />
        <Route path="cortes" element={<OutagesPage />} />
        <Route path="avisos" element={<NotificationsPage />} />
      </Route>

      <Route
        path="/panel"
        element={
          <ProtectedRoute roles={STAFF_ROLES}>
            <PanelLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<PanelHomePage />} />
        <Route path="sectores" element={<SectorsAdminPage />} />
        <Route path="sectores/nuevo" element={<SectorEditorPage />} />
        <Route path="sectores/:id" element={<SectorEditorPage />} />
        <Route path="cortes" element={<OutagesAdminPage />} />
        <Route
          path="usuarios"
          element={
            <ProtectedRoute roles={['ADMIN']}>
              <UsersPage />
            </ProtectedRoute>
          }
        />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
