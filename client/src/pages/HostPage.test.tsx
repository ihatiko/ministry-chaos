import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import type { GameStateDTO } from "@moc/shared";
import { makeGameState } from "../test/game-fixture.js";
import { makeLogs, makeRoundView, makeSetupView } from "../test/host-fixture.js";

// WebGL в jsdom не работает — мокаем воксель-город заглушкой.
vi.mock("../features/city/VoxelCity.js", () => ({
  default: () => <div data-testid="voxel-stub" />,
}));

// Авторизация: текущий пользователь — ведущий (admin).
vi.mock("../features/auth/auth-context.js", () => ({
  useAuth: () => ({
    user: { id: "admin", name: "Ведущий", role: "admin", ministryId: null },
    loading: false,
    login: vi.fn(),
    logout: vi.fn(),
  }),
}));

const apiMock = vi.fn();
vi.mock("../shared/api/client.js", async () => {
  const actual = await vi.importActual<typeof import("../shared/api/client.js")>(
    "../shared/api/client.js",
  );
  return { ...actual, api: (...args: unknown[]) => apiMock(...args) };
});

import { ApiError } from "../shared/api/client.js";
import { HostPage } from "./HostPage.js";

type Handler = (opts?: RequestInit) => unknown;

// Маршрутизатор api-мока: ключ «МЕТОД /путь», query отбрасывается.
function route(handlers: Record<string, Handler>) {
  apiMock.mockImplementation(async (path: string, opts?: RequestInit) => {
    const method = (opts?.method ?? "GET").toUpperCase();
    const clean = path.split("?")[0];
    const h = handlers[`${method} ${clean}`] ?? handlers[clean];
    if (!h) throw new Error(`нет маршрута для ${method} ${clean}`);
    return h(opts);
  });
}

function called(method: string, path: string): boolean {
  return apiMock.mock.calls.some((call: unknown[]) => {
    const [p, o] = call as [string, RequestInit?];
    const m = (o?.method ?? "GET").toUpperCase();
    return m === method && p.split("?")[0] === path;
  });
}

function setupGame(): GameStateDTO {
  return { ...makeGameState(), gameStatus: "setup", round: { number: 0, status: "setup" } };
}

function renderHost() {
  return render(
    <MemoryRouter>
      <HostPage />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  apiMock.mockReset();
  // Подавляем заставку смены раунда в интерактивных тестах: ведущий уже «видел» раунд.
  localStorage.setItem("moc_seen_round", "99");
});
afterEach(() => {
  vi.clearAllMocks();
});

describe("HostPage — фаза setup", () => {
  beforeEach(() => {
    route({
      "GET /game": () => setupGame(),
      "GET /admin/setup": () => makeSetupView(),
      "PUT /admin/setup": () => makeSetupView(),
      "POST /admin/start": () => ({ ok: true, gameStatus: "in_progress", round: 1 }),
    });
  });

  it("рендерит весь пул из 18 министерств, по умолчанию 8 включены", async () => {
    renderHost();
    await screen.findByText("Настройка игры");

    // у каждого из 18 министерств — тумблер участия «В игре / Не в игре»
    expect(screen.getAllByRole("button", { name: "В игре" })).toHaveLength(18);
    expect(screen.getAllByRole("button", { name: "Не в игре" })).toHaveLength(18);
    // живой/бот-тумблер и поля — только у 8 включённых
    expect(screen.getAllByRole("button", { name: "Живой" })).toHaveLength(8);
    expect(screen.getAllByRole("button", { name: "Бот" })).toHaveLength(8);
    // имя/PIN министерства-цифры (включено, живой) присутствуют
    expect(screen.getByLabelText("Название министерства 1")).toBeInTheDocument();
    expect(screen.getByLabelText("PIN 1")).toBeInTheDocument();
    expect(screen.getByLabelText("Имя игрока 1")).toBeInTheDocument();
  });

  it("выключение министерства скрывает его поля имя/PIN", async () => {
    const user = userEvent.setup();
    renderHost();
    await screen.findByText("Настройка игры");

    expect(screen.getByLabelText("Название министерства 1")).toBeInTheDocument();
    // выключаем первое министерство (digital)
    const offButtons = screen.getAllByRole("button", { name: "Не в игре" });
    await user.click(offButtons[0]);

    await waitFor(() =>
      expect(
        screen.queryByLabelText("Название министерства 1"),
      ).not.toBeInTheDocument(),
    );
    expect(screen.queryByLabelText("PIN 1")).not.toBeInTheDocument();
    // теперь включённых 7 → Живой-тумблеров тоже 7
    expect(screen.getAllByRole("button", { name: "Живой" })).toHaveLength(7);
  });

  it("меньше 2 включённых министерств блокирует сохранение", async () => {
    const user = userEvent.setup();
    renderHost();
    await screen.findByText("Настройка игры");

    // выключаем 7 из 8 включённых (digital, index 0, оставляем)
    for (let i = 0; i < 7; i++) {
      const offs = screen.getAllByRole("button", { name: "Не в игре" });
      await user.click(offs[i + 1]);
    }
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/минимум 2 министерства/);
    expect(
      screen.getByRole("button", { name: "Сохранить настройки" }),
    ).toBeDisabled();
  });

  it("дубль PIN блокирует сохранение и показывает ошибку, PUT не вызывается", async () => {
    const user = userEvent.setup();
    renderHost();
    await screen.findByText("Настройка игры");

    const pin2 = screen.getByLabelText("PIN 2");
    await user.clear(pin2);
    await user.type(pin2, "1000"); // == PIN министерства №1

    expect((await screen.findAllByText(/не уникален/)).length).toBeGreaterThan(0);
    const save = screen.getByRole("button", { name: "Сохранить настройки" });
    expect(save).toBeDisabled();
    await user.click(save);
    expect(called("PUT", "/admin/setup")).toBe(false);
  });

  it("пустое название министерства блокирует сохранение", async () => {
    const user = userEvent.setup();
    renderHost();
    await screen.findByText("Настройка игры");

    await user.clear(screen.getByLabelText("Название министерства 1"));
    expect(await screen.findByText(/название обязательно/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Сохранить настройки" })).toBeDisabled();
  });

  it("ноль живых министров блокирует сохранение", async () => {
    const user = userEvent.setup();
    renderHost();
    await screen.findByText("Настройка игры");

    for (const bot of screen.getAllByRole("button", { name: "Бот" })) {
      await user.click(bot);
    }
    expect(await screen.findByText(/хотя бы один живой/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Сохранить настройки" })).toBeDisabled();
  });

  it("«Сохранить настройки» вызывает PUT и показывает статус сохранения", async () => {
    const user = userEvent.setup();
    renderHost();
    await screen.findByText("Настройка игры");

    await user.click(screen.getByRole("button", { name: "Сохранить настройки" }));
    await waitFor(() => expect(called("PUT", "/admin/setup")).toBe(true));
    expect(await screen.findByText("Настройки сохранены")).toBeInTheDocument();
  });

  it("«Начать игру» вызывает POST start", async () => {
    const user = userEvent.setup();
    renderHost();
    await screen.findByText("Настройка игры");

    await user.click(screen.getByRole("button", { name: "Начать игру" }));
    await waitFor(() => expect(called("POST", "/admin/start")).toBe(true));
  });
});

describe("HostPage — фаза in_progress (пульт)", () => {
  function baseRoutes(extra: Record<string, Handler> = {}) {
    route({
      "GET /game": () => makeGameState(),
      "GET /admin/round": () => makeRoundView(),
      "GET /admin/logs": () => ({ logs: makeLogs() }),
      "GET /history": () => [],
      ...extra,
    });
  }

  it("показывает, кто сдал/не сдал ход", async () => {
    baseRoutes();
    renderHost();
    await screen.findByText("Управление раундом");

    expect(await screen.findByText("2 из 8 сдали")).toBeInTheDocument();
    const subs = screen.getAllByText("сдал");
    expect(subs.length).toBe(2);
    expect(screen.getAllByText("не сдал").length).toBe(6);
  });

  it("«Обработать раунд» вызывает POST; при 422 показывает сообщение и «Повторить»", async () => {
    const user = userEvent.setup();
    baseRoutes({
      "POST /admin/process-round": () => {
        throw new ApiError(422, "Модель вернула невалидный ответ даже после repair", {
          retriable: true,
        });
      },
    });
    renderHost();
    await screen.findByText("Управление раундом");

    await user.click(screen.getByRole("button", { name: "Обработать раунд" }));
    await waitFor(() => expect(called("POST", "/admin/process-round")).toBe(true));
    expect(await screen.findByText("Обработка не удалась")).toBeInTheDocument();
    expect(screen.getByText(/невалидный ответ/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Повторить" })).toBeInTheDocument();
  });

  it("«Обработать раунд»: при 502 (сеть/ключ) показывает сообщение и «Повторить»", async () => {
    const user = userEvent.setup();
    baseRoutes({
      "POST /admin/process-round": () => {
        throw new ApiError(502, "Игровой мастер недоступен, попробуйте ещё раз", {
          retriable: true,
        });
      },
    });
    renderHost();
    await screen.findByText("Управление раундом");

    await user.click(screen.getByRole("button", { name: "Обработать раунд" }));
    await waitFor(() => expect(called("POST", "/admin/process-round")).toBe(true));
    expect(await screen.findByText("Обработка не удалась")).toBeInTheDocument();
    expect(screen.getByText(/Игровой мастер недоступен/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Повторить" })).toBeInTheDocument();
  });

  it("«Сбросить игру» требует подтверждения и затем вызывает POST reset", async () => {
    const user = userEvent.setup();
    baseRoutes({ "POST /admin/reset": () => ({ ok: true, gameStatus: "setup" }) });
    renderHost();
    await screen.findByText("Управление раундом");

    await user.click(screen.getByRole("button", { name: "Сбросить игру" }));
    // появилась модалка, reset ещё не вызван
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(called("POST", "/admin/reset")).toBe(false);

    const dialog = screen.getByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Сбросить" }));
    await waitFor(() => expect(called("POST", "/admin/reset")).toBe(true));
  });

  it("логи модели рендерятся из GET logs по раскрытию панели", async () => {
    const user = userEvent.setup();
    baseRoutes();
    renderHost();
    await screen.findByText("Управление раундом");

    await user.click(screen.getByRole("button", { name: /Логи модели/ }));
    await waitFor(() => expect(called("GET", "/admin/logs")).toBe(true));
    expect(await screen.findByText("process-round")).toBeInTheDocument();
    expect(screen.getByText("bot-decision")).toBeInTheDocument();
  });

  it("«Финализировать» скрыта, пока 12-й раунд не обработан", async () => {
    baseRoutes(); // round 3, collecting
    renderHost();
    await screen.findByText("Управление раундом");

    expect(
      screen.queryByRole("button", { name: "Финализировать игру" }),
    ).not.toBeInTheDocument();
  });

  function finalRoutes(extra: Record<string, Handler> = {}) {
    route({
      "GET /game": () => ({
        ...makeGameState(),
        round: { number: 12, status: "processed" },
      }),
      "GET /admin/round": () => makeRoundView(),
      "GET /admin/logs": () => ({ logs: makeLogs() }),
      "GET /history": () => [],
      ...extra,
    });
  }

  it("«Финализировать» активна после 12-го раунда и вызывает POST finalize", async () => {
    const user = userEvent.setup();
    finalRoutes({
      "POST /admin/finalize": () => ({
        report: {
          countryOutcome: "стабильность",
          primeMinister: { ministryId: "digital", reason: "ок" },
          mostUsefulMinister: { ministryId: "digital", reason: "ок" },
          mostDangerousMinister: { ministryId: "security", reason: "ок" },
          chaosSource: { ministryId: "ecology", reason: "ок" },
          bestCrisisManager: { ministryId: "infrastructure", reason: "ок" },
          yearReview: "Год ровный.",
        },
      }),
    });
    renderHost();
    await screen.findByText("Управление раундом");

    const finalize = await screen.findByRole("button", { name: "Финализировать игру" });
    await user.click(finalize);
    await waitFor(() => expect(called("POST", "/admin/finalize")).toBe(true));
  });

  it("ошибка финализации показывает сообщение и «Повторить»", async () => {
    const user = userEvent.setup();
    finalRoutes({
      "POST /admin/finalize": () => {
        throw new ApiError(422, "Модель вернула невалидный финальный отчёт", {
          retriable: true,
        });
      },
    });
    renderHost();
    await screen.findByText("Управление раундом");

    await user.click(
      await screen.findByRole("button", { name: "Финализировать игру" }),
    );
    await waitFor(() => expect(called("POST", "/admin/finalize")).toBe(true));
    expect(await screen.findByText("Финализация не удалась")).toBeInTheDocument();
    expect(screen.getByText(/невалидный финальный отчёт/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Повторить" })).toBeInTheDocument();
  });
});
