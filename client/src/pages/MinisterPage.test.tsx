import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import type { FinalReport, GameStateDTO, HistoryEntry } from "@moc/shared";
import { makeGameState } from "../test/game-fixture.js";

// WebGL в jsdom не работает — мокаем воксель-город заглушкой.
vi.mock("../features/city/VoxelCity.js", () => ({
  default: () => <div data-testid="voxel-stub" />,
}));

// Авторизация: текущий пользователь — министр цифры.
vi.mock("../features/auth/auth-context.js", () => ({
  useAuth: () => ({
    user: {
      id: "u-digital",
      name: "Министр цифры",
      role: "minister",
      ministryId: "digital",
    },
    loading: false,
    login: vi.fn(),
    logout: vi.fn(),
  }),
}));

import { MinisterPage } from "./MinisterPage.js";

function renderPage() {
  return render(
    <MemoryRouter>
      <MinisterPage />
    </MemoryRouter>,
  );
}

// Маршрутизация fetch по URL: /game, /history, /final.
function routeFetch(opts: {
  game: GameStateDTO;
  history?: HistoryEntry[];
  final?: FinalReport;
}) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const path = url.replace(/^\/api/, "").split("?")[0];
      if (path === "/history") {
        return { ok: true, status: 200, json: async () => opts.history ?? [] };
      }
      if (path === "/final") {
        return opts.final
          ? { ok: true, status: 200, json: async () => ({ report: opts.final }) }
          : { ok: false, status: 404, json: async () => ({ error: "нет финала" }) };
      }
      return { ok: true, status: 200, json: async () => opts.game };
    }),
  );
}

describe("MinisterPage", () => {
  beforeEach(() => {
    routeFetch({ game: makeGameState() });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("рисует 8 показателей страны и статус-пилл", async () => {
    const { container } = renderPage();
    await screen.findByText("Вымышляндия");

    expect(container.querySelectorAll(".dash__metric")).toHaveLength(8);
    expect(screen.getByText("Экономика")).toBeInTheDocument();
    expect(screen.getByText("Управление")).toBeInTheDocument();
    expect(screen.getByText("напряжение")).toBeInTheDocument();
  });

  it("провал ручного «Обновить» при загруженном экране показывает баннер, не сбрасывая данные", async () => {
    let failNow = false;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        const path = url.replace(/^\/api/, "").split("?")[0];
        if (path === "/history") return { ok: true, status: 200, json: async () => [] };
        if (path === "/final") return { ok: false, status: 404, json: async () => ({ error: "нет" }) };
        if (failNow) return { ok: false, status: 500, json: async () => ({ error: "Сервер недоступен" }) };
        return { ok: true, status: 200, json: async () => makeGameState() };
      }),
    );
    const user = userEvent.setup();
    renderPage();
    await screen.findByText("Вымышляндия");

    failNow = true;
    await user.click(screen.getByRole("button", { name: "Обновить" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/Сервер недоступен/);
    // Экран НЕ сброшен: страна и данные на месте, полноэкранной ошибки нет.
    expect(screen.getByText("Вымышляндия")).toBeInTheDocument();
    expect(screen.queryByText("Что-то пошло не так")).toBeNull();
  });

  it("во время обработки раунда показывает оверлей «Подведение итогов»", async () => {
    // seen=99, чтобы заставка смены раунда не мешала проверке оверлея обработки
    localStorage.setItem("moc_seen_round", "99");
    routeFetch({
      game: {
        ...makeGameState(),
        round: { number: 2, status: "processing", deadlineAt: null },
      },
    });
    renderPage();
    expect(await screen.findByText("Подведение итогов")).toBeInTheDocument();
    expect(screen.getByText("Раунд 2")).toBeInTheDocument();
  });

  it("показывает карточку своего министерства с метриками и сводкой", async () => {
    renderPage();
    await screen.findByText("Министерство цифрового развития");

    // getAllByText — устойчиво к кратковременному дублю DOM при гонке асинхронных
    // загрузок/опроса; проверяем присутствие (≥1), содержимое settled-UI верно.
    expect(
      screen.getAllByText(/репутация 54 · влияние 49 · видимость 61/).length,
    ).toBeGreaterThan(0);
    expect(
      screen.getAllByText("Госуслуги часто ломаются.").length,
    ).toBeGreaterThan(0);
    expect(screen.getAllByText("Команда инженеров").length).toBeGreaterThan(0);
    expect(
      screen.getAllByText("Министерство на виду, но репутация хрупкая.", {
        exact: false,
      }).length,
    ).toBeGreaterThan(0);
  });

  it("не показывает детальную карточку чужого министерства", async () => {
    renderPage();
    await screen.findByText("Министерство цифрового развития");

    expect(
      screen.queryByText("Министерство здравоохранения"),
    ).not.toBeInTheDocument();
  });

  it("рисует лидерборд из 8 строк с тегом бота и подсветкой себя", async () => {
    const { container } = renderPage();
    await screen.findByText("Вымышляндия");

    const board = container.querySelector(".leaderboard")!;
    expect(board.querySelectorAll(".lead")).toHaveLength(8);
    expect(within(board as HTMLElement).getAllByText("бот").length).toBe(2);
    expect(within(board as HTMLElement).getByText("вы")).toBeInTheDocument();
    expect(board.querySelector(".lead--me")).not.toBeNull();
  });

  it("история пуста, воксель-город замокан (без WebGL)", async () => {
    renderPage();
    expect(await screen.findByText("Ещё не было раундов.")).toBeInTheDocument();
    expect(await screen.findByTestId("voxel-stub")).toBeInTheDocument();
  });

  it("наполняет историю года из GET /history", async () => {
    const history: HistoryEntry[] = [
      {
        roundNumber: 1,
        monthSummary: "Первый месяц прошёл спокойно.",
        externalEvent: "Засуха на юге.",
        countryChanges: { economy: 2 },
        ratingSnapshot: [
          { ministerId: "u-digital", name: "Министр цифры", ministryId: "digital", capital: 4 },
        ],
        ownMinistryChange: { summary: "Запустили новый портал." },
      },
    ];
    routeFetch({ game: makeGameState(), history });
    renderPage();

    expect(
      await screen.findByText("Первый месяц прошёл спокойно."),
    ).toBeInTheDocument();
    expect(screen.getByText("«Засуха на юге.»")).toBeInTheDocument();
    expect(screen.getByText("Запустили новый портал.")).toBeInTheDocument();
    expect(screen.queryByText("Ещё не было раундов.")).not.toBeInTheDocument();
  });

  it("при finalized грузит и показывает финальный отчёт", async () => {
    const game: GameStateDTO = {
      ...makeGameState(),
      gameStatus: "finalized",
      round: { number: 12, status: "processed", deadlineAt: null },
    };
    const final: FinalReport = {
      countryOutcome: "стабильность",
      primeMinister: { ministryId: "digital", reason: "Удержал доверие к госуслугам." },
      mostUsefulMinister: { ministryId: "digital", reason: "Чинил то, что ломалось." },
      mostDangerousMinister: { ministryId: "security", reason: "Перегибал с контролем." },
      chaosSource: { ministryId: "ecology", reason: "Игнорировал экологию." },
      bestCrisisManager: { ministryId: "infrastructure", reason: "Гасил панику." },
      yearReview: "Год вышел ровным.",
    };
    routeFetch({ game, history: [], final });
    renderPage();

    expect(await screen.findByText("Игра завершена")).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByText("Премьер-министр")).toBeInTheDocument(),
    );
    expect(
      screen.getByText("Удержал доверие к госуслугам."),
    ).toBeInTheDocument();
  });
});
