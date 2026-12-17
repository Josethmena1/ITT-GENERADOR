import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { CalmLoader } from './components/ui/CalmLoader';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AdminPanelPage } from './pages/admin/AdminPanelPage';
import { LoginPage } from './pages/auth/LoginPage';
import { ResetPasswordPage } from './pages/auth/ResetPasswordPage';
import { SecurityPage } from './pages/auth/SecurityPage';
import { ManagerPanelPage } from './pages/encargado/ManagerPanelPage';
import { CreateReportPage } from './pages/tecnico/CreateReportPage';
import { EditReportPage } from './pages/tecnico/EditReportPage';
import { MyReportsPage } from './pages/tecnico/MyReportsPage';
import type { UserRole } from './types';

function RoleHomeRedirect() {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-[#F8FAFC]">
        <CalmLoader message="Cargando sesión..." />
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  if (user.rol === 'encargado') return <Navigate to="/panel-informes" replace />;
  if (user.rol === 'admin') return <Navigate to="/administracion" replace />;
  return <Navigate to="/mis-informes" replace />;
}

function ProtectedRoute({
  roles,
  children,
}: {
  roles: UserRole[];
  children: React.ReactNode;
}) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-[#F8FAFC]">
        <CalmLoader message="Verificando acceso..." />
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  if (!roles.includes(user.rol)) return <RoleHomeRedirect />;
  return <>{children}</>;
}

function PublicOnlyLogin() {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-[#F8FAFC]">
        <CalmLoader message="Iniciando ITT GENERADOR..." />
      </div>
    );
  }
  if (user) return <RoleHomeRedirect />;
  return <LoginPage />;
}

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<RoleHomeRedirect />} />
          <Route path="/login" element={<PublicOnlyLogin />} />
          <Route path="/restablecer-contrasena" element={<ResetPasswordPage />} />
          <Route
            path="/seguridad"
            element={
              <ProtectedRoute roles={['tecnico', 'encargado', 'admin']}>
                <SecurityPage />
              </ProtectedRoute>
            }
          />

          {/* Técnico y Admin */}
          <Route
            path="/mis-informes"
            element={
              <ProtectedRoute roles={['tecnico', 'admin']}>
                <MyReportsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/informes/nuevo"
            element={
              <ProtectedRoute roles={['tecnico', 'admin']}>
                <CreateReportPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/informes/:id/crear"
            element={
              <ProtectedRoute roles={['tecnico', 'admin']}>
                <CreateReportPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/informes/:id/editar"
            element={
              <ProtectedRoute roles={['tecnico', 'encargado', 'admin']}>
                <EditReportPage />
              </ProtectedRoute>
            }
          />

          {/* Encargado y Admin */}
          <Route
            path="/panel-informes"
            element={
              <ProtectedRoute roles={['encargado', 'admin']}>
                <ManagerPanelPage />
              </ProtectedRoute>
            }
          />

          {/* Solo Admin */}
          <Route
            path="/administracion"
            element={
              <ProtectedRoute roles={['admin']}>
                <AdminPanelPage />
              </ProtectedRoute>
            }
          />

          <Route path="*" element={<RoleHomeRedirect />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
