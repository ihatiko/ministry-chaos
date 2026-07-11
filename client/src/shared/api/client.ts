// Тонкая обёртка над fetch: базовый /api, Bearer из localStorage, JSON, бросок на !ok.

export const TOKEN_KEY = "moc_token";

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string): void {
  localStorage.setItem(TOKEN_KEY, token);
}

export function clearToken(): void {
  localStorage.removeItem(TOKEN_KEY);
}

// Глобальный обработчик протухшей сессии. AuthProvider регистрирует его, чтобы
// при 401 в рантайме (протух/отозван токен по ходу партии) сбросить пользователя
// и увести на /login, а не крутить бесконечный молчаливый 401-шторм в поллинге.
type UnauthorizedHandler = () => void;
let unauthorizedHandler: UnauthorizedHandler | null = null;
export function setUnauthorizedHandler(fn: UnauthorizedHandler | null): void {
  unauthorizedHandler = fn;
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    /** Сырое тело ответа — например, { error, fields } при 400 валидации. */
    public body?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }

  /** Список подробностей валидации (поле fields в теле 400), если он есть. */
  get fields(): string[] {
    const f = (this.body as { fields?: unknown } | null)?.fields;
    return Array.isArray(f) ? f.filter((x): x is string => typeof x === "string") : [];
  }
}

export async function api<T = unknown>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  const token = getToken();
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const res = await fetch(`/api${path}`, { ...options, headers });

  // Сессия протухла/отозвана во время работы: был токен, но сервер вернул 401.
  // Чистим токен и уводим на логин через зарегистрированный обработчик. Логин-запрос
  // (token отсутствует) сюда не попадёт — его 401 (неверный PIN) остаётся локальным.
  if (res.status === 401 && token) {
    clearToken();
    unauthorizedHandler?.();
  }

  if (res.status === 204) {
    return undefined as T;
  }

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const message =
      (data && typeof data.error === "string" && data.error) ||
      `Ошибка запроса (${res.status})`;
    throw new ApiError(res.status, message, data);
  }
  return data as T;
}
