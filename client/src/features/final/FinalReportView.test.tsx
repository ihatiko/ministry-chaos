import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import type { FinalReport, LeaderboardEntry, MinistrySummary } from "@moc/shared";
import { FinalReportView } from "./FinalReportView.js";

const ministries: MinistrySummary[] = [
  { id: "economy", name: "Министерство экономики", isBot: false, enabled: true, reputation: 60, influence: 55, visibility: 50, problemsCount: 1 },
  { id: "security", name: "Министерство безопасности", isBot: true, enabled: true, reputation: 40, influence: 45, visibility: 60, problemsCount: 2 },
  { id: "ecology", name: "Министерство экологии и ресурсов", isBot: false, enabled: true, reputation: 38, influence: 41, visibility: 33, problemsCount: 3 },
  { id: "infrastructure", name: "Министерство инфраструктуры", isBot: false, enabled: true, reputation: 52, influence: 49, visibility: 44, problemsCount: 0 },
];

const leaderboard: LeaderboardEntry[] = [
  { ministerId: "u-economy", name: "Министр экономики", ministryId: "economy", capital: 24 },
  { ministerId: "u-infrastructure", name: "Министр инфраструктуры", ministryId: "infrastructure", capital: 11 },
];

function baseReport(): FinalReport {
  return {
    countryOutcome: "успех",
    primeMinister: { ministryId: "economy", reason: "Удержал бюджет и доверие бизнеса." },
    mostUsefulMinister: { ministryId: "economy", reason: "Запустил реформы без паники." },
    mostDangerousMinister: { ministryId: "security", reason: "Раздувал угрозы ради влияния." },
    chaosSource: { ministryId: "ecology", reason: "Срывал сроки и плодил проблемы." },
    bestCrisisManager: { ministryId: "infrastructure", reason: "Погасил валютную панику за неделю." },
    yearReview: "Год начался тревожно.\n\nНо к декабрю страна выровнялась.",
  };
}

function renderView(report: FinalReport) {
  return render(
    <FinalReportView
      report={report}
      ministries={ministries}
      leaderboard={leaderboard}
      countryName="Вымышляндия"
      botMinistryIds={new Set(["security"])}
    />,
  );
}

describe("FinalReportView", () => {
  it("показывает премьера с именем и обоснованием, награды и разбор года", () => {
    renderView(baseReport());

    expect(screen.getByText("Премьер-министр")).toBeInTheDocument();
    // имя резолвится через ministries[]
    expect(screen.getByText("Удержал бюджет и доверие бизнеса.")).toBeInTheDocument();
    expect(
      screen.getByText("Год успеха"),
    ).toBeInTheDocument();

    // награды с названиями министерств + reason
    expect(screen.getByText("Самый полезный")).toBeInTheDocument();
    expect(screen.getByText("Запустил реформы без паники.")).toBeInTheDocument();
    expect(screen.getByText("Самый опасный")).toBeInTheDocument();
    expect(screen.getByText("Раздувал угрозы ради влияния.")).toBeInTheDocument();
    expect(screen.getByText("Главный источник хаоса")).toBeInTheDocument();
    expect(screen.getByText("Лучший кризисный менеджер")).toBeInTheDocument();
    expect(screen.getByText("Погасил валютную панику за неделю.")).toBeInTheDocument();

    // разбор года — оба абзаца
    expect(screen.getByText("Год начался тревожно.")).toBeInTheDocument();
    expect(screen.getByText("Но к декабрю страна выровнялась.")).toBeInTheDocument();

    // нет блока коллапса
    expect(screen.queryByText("Победителя нет")).not.toBeInTheDocument();
  });

  it("при коллапсе нет премьера, видно объяснение коллапса", () => {
    const report = baseReport();
    report.countryOutcome = "коллапс";
    report.primeMinister = null;
    report.collapseExplanation = {
      whyNoWinner: "Никто не набрал доверия — все тянули одеяло.",
      mainCulprit: "Министерство безопасности раскачивало панику.",
      whoTriedToSave: "Министерство инфраструктуры гасило пожары в одиночку.",
      lesson: "Без координации даже сильные тонут вместе.",
    };

    renderView(report);

    expect(screen.getByText("Победителя нет")).toBeInTheDocument();
    expect(screen.queryByText("Премьер-министр")).not.toBeInTheDocument();

    expect(screen.getByText("Никто не набрал доверия — все тянули одеяло.")).toBeInTheDocument();
    expect(screen.getByText("Министерство безопасности раскачивало панику.")).toBeInTheDocument();
    expect(screen.getByText("Министерство инфраструктуры гасило пожары в одиночку.")).toBeInTheDocument();
    expect(screen.getByText("Без координации даже сильные тонут вместе.")).toBeInTheDocument();
    expect(screen.getByText("Коллапс государства")).toBeInTheDocument();

    // финальный лидерборд всё равно показан
    const board = document.querySelector(".leaderboard")!;
    expect(within(board as HTMLElement).getByText("Министр экономики")).toBeInTheDocument();
  });
});
