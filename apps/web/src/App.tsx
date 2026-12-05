import { Navigate, Route, Routes } from 'react-router-dom';
import { STAFF_ROLES } from '@aquagest/shared';
import { ProtectedRoute, PublicOnlyRoute } from './auth/routes';
import { CitizenLayout, PanelLayout } from './components/layouts';
import { ClaimDetailPage, MyClaimsPage, NewClaimPage } from './pages/citizen/ClaimsPages';
import { CitizenHomePage } from './pages/citizen/CitizenHomePage';
import { ConsumptionPage } from './pages/citizen/ConsumptionPage';
import { IncidentsMapPage } from './pages/citizen/IncidentsMapPage';
import { MyReportDetailPage, MyReportsPage } from './pages/citizen/MyReportsPage';
import { NotificationsPage } from './pages/citizen/NotificationsPage';
import { OutagesPage } from './pages/citizen/OutagesPage';
import { ReportPage } from './pages/citizen/ReportPage';
import { SchedulesPage } from './pages/citizen/SchedulesPage';
import { HomePage } from './pages/HomePage';
import { LoginPage } from './pages/LoginPage';
import { AnomalousReadingsPage } from './pages/panel/AnomalousReadingsPage';
import { AuditPage } from './pages/panel/AuditPage';
import { ClaimsAdminPage } from './pages/panel/ClaimsAdminPage';
import { CrewsPage } from './pages/panel/CrewsPage';
import { IncidentsAdminPage } from './pages/panel/IncidentsAdminPage';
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
        <Route path="reportar" element={<ReportPage />} />
        <Route path="incidencias" element={<IncidentsMapPage />} />
        <Route path="mis-reportes" element={<MyReportsPage />} />
        <Route path="mis-reportes/:id" element={<MyReportDetailPage />} />
        <Route path="reclamos" element={<MyClaimsPage />} />
        <Route path="reclamos/nuevo" element={<NewClaimPage />} />
        <Route path="reclamos/:id" element={<ClaimDetailPage />} />
        <Route path="consumo" element={<ConsumptionPage />} />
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
        <Route path="incidencias" element={<IncidentsAdminPage />} />
        <Route path="reclamos" element={<ClaimsAdminPage />} />
        <Route path="consumo" element={<AnomalousReadingsPage />} />
        <Route
          path="cuadrillas"
          element={
            <ProtectedRoute roles={['SUPERVISOR', 'ADMIN']}>
              <CrewsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="usuarios"
          element={
            <ProtectedRoute roles={['ADMIN']}>
              <UsersPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="auditoria"
          element={
            <ProtectedRoute roles={['ADMIN']}>
              <AuditPage />
            </ProtectedRoute>
          }
        />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
