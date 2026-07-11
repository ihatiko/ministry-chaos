import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  api,
  ApiError,
  getToken,
  setToken,
  clearToken,
  setUnauthorizedHandler,
} from "./client.js";

// Утилита: мок fetch с заданным ответом.
function mockFetch(res: Partial<Response> & { jsonData?: unknown }) {
  const fn = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) =>
    ({
      status: res.status ?? 200,
      ok: res.ok ?? ((res.status ?? 200) >= 200 && (res.status ?? 200) < 300),
      json: async () => {
        if ("jsonData" in res) return res.jsonData;
        throw new Error("no body");
      },
    }) as unknown as Response,
  );
  vi.stubGlobal("fetch", fn);
  return fn;
}

function headersOf(fn: ReturnType<typeof mockFetch>): Headers {
  return (fn.mock.calls[0]?.[1]?.headers ?? new Headers()) as Headers;
}

describe("api client", () => {
  beforeEach(() => {
    localStorage.clear();
    setUnauthorizedHandler(null);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("ставит Content-Type для запроса с телом", async () => {
    const fn = mockFetch({ status: 200, jsonData: { ok: true } });
    await api("/x", { method: "POST", body: JSON.stringify({ a: 1 }) });
    const headers = headersOf(fn);
    expect(headers.get("Content-Type")).toBe("application/json");
  });

  it("добавляет Authorization из localStorage, если токен есть", async () => {
    setToken("jwt-abc");
    const fn = mockFetch({ status: 200, jsonData: {} });
    await api("/x");
    const headers = headersOf(fn);
    expect(headers.get("Authorization")).toBe("Bearer jwt-abc");
  });

  it("не шлёт Authorization без токена", async () => {
    const fn = mockFetch({ status: 200, jsonData: {} });
    await api("/x");
    const headers = headersOf(fn);
    expect(headers.has("Authorization")).toBe(false);
  });

  it("возвращает undefined на 204 без парсинга тела", async () => {
    mockFetch({ status: 204 });
    await expect(api("/x")).resolves.toBeUndefined();
  });

  it("бросает ApiError с message из body.error при !ok", async () => {
    mockFetch({ status: 400, ok: false, jsonData: { error: "Плохое поле", fields: ["a"] } });
    const err = (await api("/x").catch((e) => e)) as ApiError;
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(400);
    expect(err.message).toBe("Плохое поле");
    expect(err.fields).toEqual(["a"]);
  });

  it("ApiError.fields безопасно пустой, если fields нет/не массив", async () => {
    mockFetch({ status: 500, ok: false, jsonData: { error: "boom" } });
    const err = (await api("/x").catch((e) => e)) as ApiError;
    expect(err.fields).toEqual([]);
  });

  it("формирует дефолтное сообщение, если body без error", async () => {
    mockFetch({ status: 503, ok: false, jsonData: {} });
    const err = (await api("/x").catch((e) => e)) as ApiError;
    expect(err.message).toMatch(/503/);
  });

  it("401 при наличии токена → чистит токен и зовёт unauthorized-обработчик", async () => {
    setToken("stale");
    const onUnauth = vi.fn();
    setUnauthorizedHandler(onUnauth);
    mockFetch({ status: 401, ok: false, jsonData: { error: "Недействительный токен" } });

    await api("/game").catch(() => undefined);

    expect(getToken()).toBeNull();
    expect(onUnauth).toHaveBeenCalledTimes(1);
  });

  it("401 БЕЗ токена (логин с неверным PIN) → обработчик не зовётся", async () => {
    const onUnauth = vi.fn();
    setUnauthorizedHandler(onUnauth);
    mockFetch({ status: 401, ok: false, jsonData: { error: "Неверный PIN" } });

    const err = (await api("/auth/login", { method: "POST", body: "{}" }).catch((e) => e)) as ApiError;

    expect(err).toBeInstanceOf(ApiError);
    expect(onUnauth).not.toHaveBeenCalled();
  });

  it("токен-хелперы: set/get/clear", () => {
    expect(getToken()).toBeNull();
    setToken("t");
    expect(getToken()).toBe("t");
    clearToken();
    expect(getToken()).toBeNull();
  });
});
