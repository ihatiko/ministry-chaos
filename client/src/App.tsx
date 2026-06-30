import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import type { Role } from "@moc/shared";
import { AuthProvider, useAuth } from "./features/auth/auth-context.js";
import { LoginPage } from "./pages/LoginPage.js";
import { MinisterPage } from "./pages/MinisterPage.js";
import { HostPage } from "./pages/HostPage.js";

function homeFor(role: Role): string {
  return role === "admin" ? "/host" : "/minister";
}

/** Гард: нет пользователя → /login; неподходящая роль → домашний экран роли. */
function ProtectedRoute({
  role,
  children,
}: {
  role: Role;
  children: React.ReactElement;
}) {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== role) return <Navigate to={homeFor(user.role)} replace />;
  return children;
}

function LoginRoute() {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (user) return <Navigate to={homeFor(user.role)} replace />;
  return <LoginPage />;
}

function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginRoute />} />
      <Route
        path="/minister"
        element={
          <ProtectedRoute role="minister">
            <MinisterPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/host"
        element={
          <ProtectedRoute role="admin">
            <HostPage />
          </ProtectedRoute>
        }
      />
      <Route path="*" element={<Navigate to="/login" replace />} />
    </Routes>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </BrowserRouter>
  );
}
