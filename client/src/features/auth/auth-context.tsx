import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import type { AuthUser, LoginResponse } from "@moc/shared";
import {
  api,
  clearToken,
  getToken,
  setToken,
  setUnauthorizedHandler,
} from "../../shared/api/client.js";

interface AuthContextValue {
  user: AuthUser | null;
  /** true, пока восстанавливаем сессию по токену из localStorage */
  loading: boolean;
  login: (pin: string) => Promise<AuthUser>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  // Протухший/отозванный токен в рантайме (401 в поллинге) → мгновенный разлогин.
  // Токен уже очищен в api(); здесь только сбрасываем пользователя, чтобы гард
  // увёл на /login и остановил молчаливый 401-шторм.
  useEffect(() => {
    setUnauthorizedHandler(() => setUser(null));
    return () => setUnauthorizedHandler(null);
  }, []);

  // Восстановление сессии после перезагрузки (F5)
  useEffect(() => {
    if (!getToken()) {
      setLoading(false);
      return;
    }
    api<{ user: AuthUser }>("/auth/me")
      .then((res) => setUser(res.user))
      .catch(() => {
        clearToken();
        setUser(null);
      })
      .finally(() => setLoading(false));
  }, []);

  async function login(pin: string): Promise<AuthUser> {
    const res = await api<LoginResponse>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ pin }),
    });
    setToken(res.token);
    setUser(res.user);
    return res.user;
  }

  function logout(): void {
    void api("/auth/logout", { method: "POST" }).catch(() => undefined);
    clearToken();
    setUser(null);
  }

  return (
    <AuthContext.Provider value={{ user, loading, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth должен использоваться внутри <AuthProvider>");
  }
  return ctx;
}
