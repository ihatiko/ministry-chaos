import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AuthProvider, useAuth } from "./auth-context.js";
import { setToken, getToken, TOKEN_KEY } from "../../shared/api/client.js";

// Мокаем сетевой api() и перехватываем 401-обработчик, который регистрирует провайдер.
const h = vi.hoisted(() => ({
  apiMock: vi.fn(),
  captured: { handler: null as null | (() => void) },
}));
vi.mock("../../shared/api/client.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../shared/api/client.js")>();
  return {
    ...actual,
    api: (...args: unknown[]) => h.apiMock(...args),
    setUnauthorizedHandler: (fn: null | (() => void)) => {
      h.captured.handler = fn;
      actual.setUnauthorizedHandler(fn);
    },
  };
});

function Probe() {
  const { user, loading, login, logout } = useAuth();
  return (
    <div>
      <span data-testid="loading">{String(loading)}</span>
      <span data-testid="user">{user ? user.name : "—"}</span>
      <button onClick={() => void login("1111")}>login</button>
      <button onClick={() => logout()}>logout</button>
    </div>
  );
}

function renderApp() {
  return render(
    <AuthProvider>
      <Probe />
    </AuthProvider>,
  );
}

describe("AuthProvider", () => {
  beforeEach(() => {
    localStorage.clear();
    h.apiMock.mockReset();
    h.captured.handler = null;
  });

  it("без токена: loading→false, пользователя нет, /auth/me не зовётся", async () => {
    renderApp();
    await waitFor(() => expect(screen.getByTestId("loading")).toHaveTextContent("false"));
    expect(screen.getByTestId("user")).toHaveTextContent("—");
    expect(h.apiMock).not.toHaveBeenCalled();
  });

  it("с токеном: восстанавливает сессию через /auth/me", async () => {
    setToken("jwt");
    h.apiMock.mockResolvedValueOnce({
      user: { name: "Министр цифры", role: "minister", ministryId: "digital" },
    });
    renderApp();
    await waitFor(() => expect(screen.getByTestId("user")).toHaveTextContent("Министр цифры"));
    expect(h.apiMock).toHaveBeenCalledWith("/auth/me");
  });

  it("протухший токен: /auth/me падает → токен снят, пользователя нет", async () => {
    setToken("stale");
    h.apiMock.mockRejectedValueOnce(new Error("401"));
    renderApp();
    await waitFor(() => expect(screen.getByTestId("loading")).toHaveTextContent("false"));
    expect(screen.getByTestId("user")).toHaveTextContent("—");
    expect(getToken()).toBeNull();
  });

  it("login сохраняет токен и пользователя", async () => {
    h.apiMock.mockResolvedValueOnce({
      token: "new-jwt",
      user: { name: "Ведущий", role: "admin", ministryId: null },
    });
    renderApp();
    await waitFor(() => expect(screen.getByTestId("loading")).toHaveTextContent("false"));

    await userEvent.click(screen.getByText("login"));

    await waitFor(() => expect(screen.getByTestId("user")).toHaveTextContent("Ведущий"));
    expect(localStorage.getItem(TOKEN_KEY)).toBe("new-jwt");
  });

  it("logout чистит токен и пользователя", async () => {
    setToken("jwt");
    h.apiMock.mockResolvedValueOnce({ user: { name: "Ведущий", role: "admin", ministryId: null } });
    h.apiMock.mockResolvedValue(undefined); // /auth/logout
    renderApp();
    await waitFor(() => expect(screen.getByTestId("user")).toHaveTextContent("Ведущий"));

    await userEvent.click(screen.getByText("logout"));

    await waitFor(() => expect(screen.getByTestId("user")).toHaveTextContent("—"));
    expect(getToken()).toBeNull();
  });

  it("зарегистрированный 401-обработчик реально сбрасывает пользователя (антизаморозка)", async () => {
    setToken("jwt");
    h.apiMock.mockResolvedValueOnce({
      user: { name: "Министр цифры", role: "minister", ministryId: "digital" },
    });
    renderApp();
    await waitFor(() => expect(screen.getByTestId("user")).toHaveTextContent("Министр цифры"));

    // Провайдер зарегистрировал обработчик; его вызов (эмуляция 401 в поллинге) чистит user.
    expect(h.captured.handler).toBeTypeOf("function");
    act(() => h.captured.handler!());

    await waitFor(() => expect(screen.getByTestId("user")).toHaveTextContent("—"));
  });
});
