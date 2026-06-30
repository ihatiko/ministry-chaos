import { describe, it, expect } from "vitest";
import type Database from "better-sqlite3";
import { makeTestDb, startGame, TEST_CONFIG } from "../test/helpers.js";
import { MockProvider } from "../llm/mock.js";
import { processRound } from "../round/process-round.js";
import { getMinisterHistory, getHistory } from "./history-repo.js";

// digital получает +5 капитала каждый раунд → абсолют растёт 5, 10, ...
function roundJson(): string {
  return JSON.stringify({
    monthSummary: "месяц обработан",
    politicalCapitalChanges: { digital: 5 },
    rating: [{ ministryId: "digital", note: "сильно" }],
  });
}

function snapshotColumn(db: Database.Database, round: number): unknown {
  const row = db
    .prepare("SELECT rating_snapshot FROM round_results WHERE round_number = ?")
    .get(round) as { rating_snapshot: string } | undefined;
  return row ? JSON.parse(row.rating_snapshot) : null;
}

describe("history — снимок рейтинга", () => {
  it("ratingSnapshot абсолютен (накапливается), а не дельта", async () => {
    const db = makeTestDb();
    startGame(db, 1, "ready");
    // Раунд 1: +5 → абсолют 5
    await processRound(db, new MockProvider([roundJson()]), TEST_CONFIG);
    // Раунд 2 создан как 'collecting'; +5 → абсолют 10
    await processRound(db, new MockProvider([roundJson()]), TEST_CONFIG);

    const history = getMinisterHistory(db, "digital");
    expect(history).toHaveLength(2);

    const digital1 = history[0].ratingSnapshot.find((e) => e.ministryId === "digital")!;
    const digital2 = history[1].ratingSnapshot.find((e) => e.ministryId === "digital")!;
    // абсолютный капитал: 5 после раунда 1, 10 после раунда 2 (а не дельта 5/5)
    expect(digital1.capital).toBe(5);
    expect(digital2.capital).toBe(10);
  });

  it("round_results.rating_snapshot заполнен абсолютным лидербордом", async () => {
    const db = makeTestDb();
    startGame(db, 1, "ready");
    await processRound(db, new MockProvider([roundJson()]), TEST_CONFIG);

    const snap = snapshotColumn(db, 1) as Array<{ ministryId: string; capital: number }>;
    expect(Array.isArray(snap)).toBe(true);
    const digital = snap.find((e) => e.ministryId === "digital")!;
    expect(digital.capital).toBe(5);
    // имя/привязка министра присутствуют (LeaderboardEntry целиком)
    expect(snap.every((e) => "ministerId" in e && "name" in e && "capital" in e)).toBe(true);

    // getHistory тоже отдаёт распарсенный снимок
    expect(getHistory(db)[0].ratingSnapshot.length).toBeGreaterThan(0);
  });

  it("запись истории не содержит сырых решений чужих министерств", async () => {
    const db = makeTestDb();
    startGame(db, 1, "ready");
    await processRound(db, new MockProvider([roundJson()]), TEST_CONFIG);

    const history = getMinisterHistory(db, "digital");
    const entry = history[0] as Record<string, unknown>;
    // в записи только разрешённые поля: ни «decisions», ни «health»-решения
    expect(entry).not.toHaveProperty("decisions");
    const keys = Object.keys(entry);
    expect(keys.sort()).toEqual(
      ["countryChanges", "externalEvent", "monthSummary", "ratingSnapshot", "roundNumber"].sort(),
    );
  });
});
