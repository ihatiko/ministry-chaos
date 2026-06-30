import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import type { HistoryEntry, MinistrySummary } from "@moc/shared";
import { HistoryTimeline } from "./HistoryTimeline.js";

const ministries: MinistrySummary[] = [
  { id: "economy", name: "Министерство экономики", isBot: false, reputation: 60, influence: 55, visibility: 50, problemsCount: 1 },
  { id: "digital", name: "Министерство цифрового развития", isBot: false, reputation: 54, influence: 49, visibility: 61, problemsCount: 2 },
];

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
  it("рендерит месяц, сводку, событие, изменения страны и рейтинг", () => {
    render(
      <HistoryTimeline
        entries={makeEntries()}
        ministries={ministries}
        ownMinisterId="u-economy"
      />,
    );

    expect(screen.getByText("Месяц 01")).toBeInTheDocument();
    expect(screen.getByText("Месяц 02")).toBeInTheDocument();
    expect(screen.getByText("Старт реформ прошёл осторожно.")).toBeInTheDocument();
    expect(screen.getByText("«Забастовка транспортников.»")).toBeInTheDocument();

    // дельты страны с подписями
    expect(screen.getByText("Экономика +3")).toBeInTheDocument();
    expect(screen.getByText("Доверие −2")).toBeInTheDocument();
    expect(screen.getByText("Безопас. −4")).toBeInTheDocument();

    // своё министерство (первый раунд)
    expect(screen.getByText("Сервисы стали стабильнее.")).toBeInTheDocument();
    expect(screen.getByText("Репутация +4")).toBeInTheDocument();

    // рейтинг-снимок — имена видны
    expect(screen.getAllByText(/Министр экономики/).length).toBeGreaterThan(0);
  });

  it("свежие месяцы идут сверху", () => {
    const { container } = render(
      <HistoryTimeline entries={makeEntries()} ministries={ministries} />,
    );
    const months = Array.from(container.querySelectorAll(".tl__mo")).map(
      (n) => n.textContent,
    );
    expect(months[0]).toBe("Месяц 02");
    expect(months[1]).toBe("Месяц 01");
  });

  it("пустая история показывает заглушку", () => {
    render(<HistoryTimeline entries={[]} ministries={ministries} />);
    expect(screen.getByText("Ещё не было раундов.")).toBeInTheDocument();
  });
});
