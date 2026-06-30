import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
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

describe("MinisterPage", () => {
  beforeEach(() => {
    const game = makeGameState();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => game,
      })),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("рисует 8 показателей страны и статус-пилл", async () => {
    const { container } = renderPage();
    await screen.findByText("Вымышляндия");

    expect(container.querySelectorAll(".dash__metric")).toHaveLength(8);
    expect(screen.getByText("Экономика")).toBeInTheDocument();
    expect(screen.getByText("Управл.")).toBeInTheDocument();
    expect(screen.getByText("напряжение")).toBeInTheDocument();
  });

  it("показывает карточку своего министерства с метриками и сводкой", async () => {
    renderPage();
    await screen.findByText("Министерство цифрового развития");

    expect(
      screen.getByText(/репутация 54 · влияние 49 · видимость 61/),
    ).toBeInTheDocument();
    expect(screen.getByText("Госуслуги часто ломаются.")).toBeInTheDocument();
    expect(screen.getAllByText("Команда инженеров").length).toBeGreaterThan(0);
    expect(
      screen.getByText("Министерство на виду, но репутация хрупкая.", {
        exact: false,
      }),
    ).toBeInTheDocument();
  });

  it("не показывает детальную карточку чужого министерства", async () => {
    renderPage();
    await screen.findByText("Министерство цифрового развития");

    expect(
      screen.queryByText("Министерство здравоохранения"),
    ).not.toBeInTheDocument();
  });

  it("рисует лидерборд из 12 строк с тегом бота и подсветкой себя", async () => {
    const { container } = renderPage();
    await screen.findByText("Вымышляндия");

    const board = container.querySelector(".leaderboard")!;
    expect(board.querySelectorAll(".lead")).toHaveLength(12);
    expect(within(board as HTMLElement).getAllByText("бот").length).toBe(3);
    expect(within(board as HTMLElement).getByText("вы")).toBeInTheDocument();
    expect(board.querySelector(".lead--me")).not.toBeNull();
  });

  it("история пуста, воксель-город замокан (без WebGL)", async () => {
    renderPage();
    expect(await screen.findByText("Ещё не было раундов.")).toBeInTheDocument();
    expect(await screen.findByTestId("voxel-stub")).toBeInTheDocument();
  });
});
