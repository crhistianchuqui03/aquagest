import { Navigate, Route, Routes } from 'react-router-dom';
import { HomePage } from './pages/HomePage';

/**
 * Rutas de la aplicación. En las siguientes fases se separan por rol:
 *  - /app/*    → App ciudadana (móvil primero)
 *  - /panel/*  → Panel de operaciones (OPERADOR, SUPERVISOR, ADMIN)
 */
export function App() {
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
