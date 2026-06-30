import { describe, it, expect } from "vitest";
import type Database from "better-sqlite3";
import { makeTestDb, TEST_CONFIG } from "../test/helpers.js";
import { MockProvider } from "../llm/mock.js";
import { getGame } from "../game/game-repo.js";
import { finalizeGame, FinalizeError } from "./finalize.js";
import { RoundProcessingError } from "./process-round.js";

const VALID_FINAL = {
  countryOutcome: "успех",
  primeMinister: { ministryId: "digital", reason: "вытащил страну из ямы" },
  mostUsefulMinister: { ministryId: "digital", reason: "максимум пользы" },
  mostDangerousMinister: { ministryId: "health", reason: "рисковал доверием" },
  chaosSource: { ministryId: "health", reason: "хаотичные ходы" },
  bestCrisisManager: { ministryId: "digital", reason: "гасил кризисы" },
  yearReview: "Год был тяжёлым, но страна устояла и окрепла к финалу.",
};

// Доводит игру до состояния «12-й раунд обработан» (готова к финалу).
function readyForFinal(db: Database.Database, round = 12): void {
  db.prepare("UPDATE game SET status = 'in_progress', current_round = ? WHERE id = 1").run(round);
  db.prepare(
    "INSERT INTO rounds (round_number, status) VALUES (?, 'processed') " +
      "ON CONFLICT(round_number) DO UPDATE SET status = excluded.status",
  ).run(round);
}

function finalReportRow(db: Database.Database): unknown | null {
  const row = db
    .prepare("SELECT report FROM final_report WHERE id = 1")
    .get() as { report: string } | undefined;
  return row ? JSON.parse(row.report) : null;
}

describe("finalizeGame — гард готовности", () => {
  it("текущий раунд < 12 → FinalizeError, игра не финализирована", async () => {
    const db = makeTestDb();
    readyForFinal(db, 11);
    await expect(
      finalizeGame(db, new MockProvider([JSON.stringify(VALID_FINAL)]), TEST_CONFIG),
    ).rejects.toThrow(FinalizeError);
    expect(getGame(db).gameStatus).toBe("in_progress");
  });

  it("12-й раунд не processed → FinalizeError", async () => {
    const db = makeTestDb();
    db.prepare("UPDATE game SET status = 'in_progress', current_round = 12 WHERE id = 1").run();
    db.prepare("INSERT INTO rounds (round_number, status) VALUES (12, 'ready')").run();
    await expect(
      finalizeGame(db, new MockProvider([JSON.stringify(VALID_FINAL)]), TEST_CONFIG),
    ).rejects.toThrow(FinalizeError);
  });

  it("игра уже finalized → FinalizeError", async () => {
    const db = makeTestDb();
    readyForFinal(db);
    db.prepare("UPDATE game SET status = 'finalized' WHERE id = 1").run();
    await expect(
      finalizeGame(db, new MockProvider([JSON.stringify(VALID_FINAL)]), TEST_CONFIG),
    ).rejects.toThrow(/уже финализирована/);
  });
});

describe("finalizeGame — успешный финал", () => {
  it("валидный отчёт → игра finalized, отчёт сохранён, премьер назначен", async () => {
    const db = makeTestDb();
    readyForFinal(db);
    const provider = new MockProvider([JSON.stringify(VALID_FINAL)]);

    const report = await finalizeGame(db, provider, TEST_CONFIG);

    expect(report.countryOutcome).toBe("успех");
    expect(report.primeMinister?.ministryId).toBe("digital");
    expect(getGame(db).gameStatus).toBe("finalized");
    expect(finalReportRow(db)).toMatchObject({
      primeMinister: { ministryId: "digital" },
    });

    // финал залогирован как final-summary
    const logs = db
      .prepare("SELECT * FROM llm_logs WHERE type = 'final-summary'")
      .all();
    expect(logs).toHaveLength(1);
  });

  it("в финальный промпт уходит итоговый рейтинг (абсолютный капитал)", async () => {
    const db = makeTestDb();
    // дать министрам капитал, чтобы лидерборд был содержательным
    db.prepare("UPDATE political_capital SET value = 9 WHERE minister_id = 'p-digital'").run();
    readyForFinal(db);
    const provider = new MockProvider([JSON.stringify(VALID_FINAL)]);
    await finalizeGame(db, provider, TEST_CONFIG);

    const finalPrompt = (
      db
        .prepare("SELECT final_prompt FROM llm_logs WHERE type = 'final-summary'")
        .get() as { final_prompt: string }
    ).final_prompt;
    expect(finalPrompt).toContain("капитал 9");
  });
});

describe("finalizeGame — enforcement коллапса", () => {
  it("country_status='коллапс' → премьер принудительно null + collapseExplanation, даже если модель вернула премьера", async () => {
    const db = makeTestDb();
    db.prepare("UPDATE game SET country_status = 'коллапс' WHERE id = 1").run();
    readyForFinal(db);
    // модель вернула премьера и НЕ дала collapseExplanation
    const provider = new MockProvider([JSON.stringify(VALID_FINAL)]);

    const report = await finalizeGame(db, provider, TEST_CONFIG);

    expect(report.countryOutcome).toBe("коллапс");
    expect(report.primeMinister).toBeNull();
    expect(report.collapseExplanation).toBeTruthy();
    expect(report.collapseExplanation?.lesson).toBeTruthy();
    // в сохранённом отчёте тоже нет премьера
    expect(finalReportRow(db)).toMatchObject({ primeMinister: null });
  });

  it("модель сказала countryOutcome='коллапс' с премьером → премьер обнуляется", async () => {
    const db = makeTestDb();
    readyForFinal(db);
    const provider = new MockProvider([
      JSON.stringify({ ...VALID_FINAL, countryOutcome: "коллапс" }),
    ]);
    const report = await finalizeGame(db, provider, TEST_CONFIG);
    expect(report.primeMinister).toBeNull();
    expect(report.collapseExplanation).toBeTruthy();
  });
});

describe("finalizeGame — невалидный ответ модели", () => {
  it("мусор + мусор → RoundProcessingError, игра не финализирована", async () => {
    const db = makeTestDb();
    readyForFinal(db);
    const provider = new MockProvider(["не json", "{ всё ещё сломано"]);
    await expect(finalizeGame(db, provider, TEST_CONFIG)).rejects.toThrow(
      RoundProcessingError,
    );
    expect(getGame(db).gameStatus).toBe("in_progress");
    expect(finalReportRow(db)).toBeNull();
  });

  it("не коллапс, но модель не назначила премьера → RoundProcessingError", async () => {
    const db = makeTestDb();
    readyForFinal(db);
    const provider = new MockProvider([
      JSON.stringify({ ...VALID_FINAL, primeMinister: null }),
    ]);
    await expect(finalizeGame(db, provider, TEST_CONFIG)).rejects.toThrow(
      RoundProcessingError,
    );
    expect(getGame(db).gameStatus).toBe("in_progress");
  });

  it("мусор → repair → валидный отчёт применяется", async () => {
    const db = makeTestDb();
    readyForFinal(db);
    const provider = new MockProvider(["не json", JSON.stringify(VALID_FINAL)]);
    const report = await finalizeGame(db, provider, TEST_CONFIG);
    expect(report.countryOutcome).toBe("успех");
    expect(getGame(db).gameStatus).toBe("finalized");
    // лог repair записан
    const rep = db.prepare("SELECT * FROM llm_logs WHERE type = 'repair'").all();
    expect(rep).toHaveLength(1);
  });
});
