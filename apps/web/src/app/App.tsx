import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { WorkspaceLayout } from '../components/WorkspaceLayout';
import { FoundationPage } from '../pages/FoundationPage';
import { AuthPage } from '../pages/AuthPage';
import { BusinessSettingsPage } from '../pages/BusinessSettingsPage';
import { AuthProvider, useAuth } from './auth';

export function App() {
  return (
    <BrowserRouter>
      <AuthProvider><AppRoutes /></AuthProvider>
    </BrowserRouter>
  );
}

function AppRoutes() {
  const { user, loading } = useAuth();
  if (loading) return <div className="auth-loading">Opening your workspace…</div>;
  return <Routes>
    <Route path="/login" element={user ? <Navigate to="/" replace /> : <AuthPage mode="login" />} />
    <Route path="/register" element={user ? <Navigate to="/" replace /> : <AuthPage mode="register" />} />
    <Route path="/forgot-password" element={<AuthPage mode="forgot" />} />
    <Route path="/reset-password" element={<AuthPage mode="reset" />} />
    <Route element={user ? <WorkspaceLayout /> : <Navigate to="/login" replace />}>
      <Route path="/" element={<FoundationPage />} />
      <Route path="/settings" element={<BusinessSettingsPage />} />
    </Route>
    <Route path="*" element={<Navigate to={user ? '/' : '/login'} replace />} />
  </Routes>;
}
