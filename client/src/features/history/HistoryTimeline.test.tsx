import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { HistoryEntry } from "@moc/shared";
import { HistoryTimeline } from "./HistoryTimeline.js";

function makeEntries(): HistoryEntry[] {
  return [
    {
      roundNumber: 1,
      monthSummary: "Старт реформ прошёл осторожно.",
      externalEvent: "Скачок цен на топливо.",
      countryChanges: { economy: 3, trust: -2 },
      ratingSnapshot: [
        { ministerId: "u-economy", name: "Министр экономики", ministryId: "economy", capital: 5 },
        { ministerId: "u-digital", name: "Министр цифры", ministryId: "digital", capital: 2 },
      ],
      ownMinistryChange: { summary: "Сервисы стали стабильнее.", reputation: 4 },
    },
    {
      roundNumber: 2,
      monthSummary: "Второй месяц принёс протесты.",
      externalEvent: "Забастовка транспортников.",
      countryChanges: { security: -4 },
      ratingSnapshot: [
        { ministerId: "u-digital", name: "Министр цифры", ministryId: "digital", capital: 7 },
        { ministerId: "u-economy", name: "Министр экономики", ministryId: "economy", capital: 6 },
      ],
    },
  ];
}

describe("HistoryTimeline", () => {
  it("последний месяц раскрыт, ранние — свёрнуты в превью", () => {
    render(
      <HistoryTimeline entries={makeEntries()} ownMinisterId="u-economy" />,
    );

    // оба месяца присутствуют заголовками
    expect(screen.getByText("Месяц 01")).toBeInTheDocument();
    expect(screen.getByText("Месяц 02")).toBeInTheDocument();

    // последний месяц (02) раскрыт — видно тело: событие, дельта, рейтинг
    expect(screen.getByText("«Забастовка транспортников.»")).toBeInTheDocument();
    expect(screen.getByText("Безопасность −4")).toBeInTheDocument();
    expect(screen.getAllByText(/Министр цифры/).length).toBeGreaterThan(0);

    // ранний месяц (01) свёрнут: сводка видна как превью, а тело скрыто
    expect(screen.getByText("Старт реформ прошёл осторожно.")).toBeInTheDocument();
    expect(screen.queryByText("Экономика +3")).not.toBeInTheDocument();
    expect(screen.queryByText("Сервисы стали стабильнее.")).not.toBeInTheDocument();
  });

  it("клик по свёрнутому месяцу раскрывает его содержимое", async () => {
    const user = userEvent.setup();
    render(
      <HistoryTimeline entries={makeEntries()} ownMinisterId="u-economy" />,
    );
    await user.click(screen.getByRole("button", { name: /Месяц 01/ }));

    expect(screen.getByText("Экономика +3")).toBeInTheDocument();
    expect(screen.getByText("Доверие −2")).toBeInTheDocument();
    expect(screen.getByText("Сервисы стали стабильнее.")).toBeInTheDocument();
    expect(screen.getByText("Репутация +4")).toBeInTheDocument();
  });

  it("свежие месяцы идут сверху", () => {
    const { container } = render(
      <HistoryTimeline entries={makeEntries()} />,
    );
    const months = Array.from(container.querySelectorAll(".tl__mo")).map(
      (n) => n.textContent,
    );
    expect(months[0]).toBe("Месяц 02");
    expect(months[1]).toBe("Месяц 01");
  });

  it("пустая история показывает заглушку", () => {
    render(<HistoryTimeline entries={[]} />);
    expect(screen.getByText("Ещё не было раундов.")).toBeInTheDocument();
  });
});
