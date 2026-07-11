import { describe, it, expect } from "vitest";
import type Database from "better-sqlite3";
import type { DecisionInput } from "@moc/shared";
import { makeTestDb, startGame, TEST_CONFIG } from "../test/helpers.js";
import { MockProvider } from "../llm/mock.js";
import { getGame, getMinistry, getRoundStatus, setTotalRounds } from "../game/game-repo.js";
import { getDecision, upsertDecision } from "../game/decision-repo.js";
import { getHistory } from "../game/history-repo.js";
import { processRound, TECHNICAL_MOVE } from "./process-round.js";

const DIGITAL_DECISION: DecisionInput = {
  mainProblem: "Госуслуги ломаются и бьют по доверию.",
  action: "Запускаем аудит и панель статусов.",
  style: "публично",
  successCriteria: "Доверие к цифре растёт без сбоев.",
  risk: "Аудит вскроет новые дыры.",
  publicExplanation: "Открыто признаём сбои и чиним.",
};

// Подать решение digital через repo (минуя HTTP-роут)
function submitDigital(db: Database.Database, round = 1): void {
  upsertDecision(db, round, "digital", DIGITAL_DECISION);
}

function capital(db: Database.Database, ministerId: string): number {
  const row = db
    .prepare("SELECT value FROM political_capital WHERE minister_id = ?")
    .get(ministerId) as { value: number } | undefined;
  return row?.value ?? NaN;
}

function logsByType(db: Database.Database, type: string): Array<Record<string, unknown>> {
  return db
    .prepare("SELECT * FROM llm_logs WHERE type = ?")
    .all(type) as Array<Record<string, unknown>>;
}

describe("processRound — успешный раунд", () => {
  it("применяет изменения, начисляет капитал по player_id, создаёт следующий раунд", async () => {
    const db = makeTestDb();
    startGame(db, 1, "ready");
    submitDigital(db);

    const roundJson = JSON.stringify({
      monthSummary: "Цифра укрепилась, здравоохранение просело.",
      countryChanges: { economy: 3, trust: -2 },
      ministryChanges: {
        digital: {
          metrics: { x: 10 },
          reputation: 4,
          summary: "Минцифры окрепло.",
          newProblems: [{ id: "d2", text: "Аудит вскрыл дыры." }],
          resolvedProblemIds: ["d1"],
        },
        health: { reputation: -3 },
      },
      newCountryProblems: [{ id: "c2", text: "Новая страновая проблема." }],
      resolvedCountryProblems: ["c1"],
      externalEvent: "СМИ хвалят прозрачность.",
      politicalCapitalChanges: { digital: 5, health: -2 },
      rating: [
        { ministryId: "digital", note: "сильно" },
        { ministryId: "health", note: "слабо" },
      ],
      hiddenConsequences: ["Дыры потребуют вложений."],
    });
    const provider = new MockProvider([roundJson]);

    const result = await processRound(db, provider, TEST_CONFIG);
    expect(result.roundNumber).toBe(1);

    // Показатели страны (дельты + кламп)
    const game = getGame(db);
    expect(game.country.metrics.economy).toBe(55);
    expect(game.country.metrics.trust).toBe(44);
    expect(game.country.summary).toBe("Цифра укрепилась, здравоохранение просело.");
    expect(game.country.problems.map((p) => p.id).sort()).toEqual(["c2"]);
    expect(game.country.events).toContain("СМИ хвалят прозрачность.");

    // Министерства
    const digital = getMinistry(db, "digital")!;
    expect(digital.state.metrics.x).toBe(58);
    expect(digital.state.reputation).toBe(54);
    expect(digital.state.summary).toBe("Минцифры окрепло.");
    expect(digital.state.problems.map((p) => p.id)).toEqual(["d2"]);
    const health = getMinistry(db, "health")!;
    expect(health.state.reputation).toBe(47);

    // Капитал — по ministry.player_id (digital→p-digital, health→p-health).
    // health получил -2 при старте 0 → капитал не уходит в минус, клампится к 0.
    expect(capital(db, "p-digital")).toBe(5);
    expect(capital(db, "p-health")).toBe(0);

    // round_results + статусы раундов
    const history = getHistory(db);
    expect(history).toHaveLength(1);
    expect(history[0].hiddenConsequences).toEqual(["Дыры потребуют вложений."]);
    expect(getRoundStatus(db, 1)).toBe("processed");
    expect(getRoundStatus(db, 2)).toBe("collecting");
    expect(getGame(db).currentRound).toBe(2);

    // лог обработки появился
    expect(logsByType(db, "process-round")).toHaveLength(1);
  });

  it("на последнем раунде (totalRounds) не создаёт следующий раунд", async () => {
    const db = makeTestDb();
    startGame(db, 1, "ready");
    setTotalRounds(db, 1); // партия из одного раунда
    submitDigital(db);

    const provider = new MockProvider([
      JSON.stringify({ monthSummary: "Единственный месяц.", rating: [] }),
    ]);
    await processRound(db, provider, TEST_CONFIG);

    // Раунд 1 обработан, но раунда 2 нет и current_round не сдвинулся.
    expect(getRoundStatus(db, 1)).toBe("processed");
    expect(getRoundStatus(db, 2)).toBeNull();
    expect(getGame(db).currentRound).toBe(1);
  });
});

describe("processRound — клампинг 0..100", () => {
  it("выходящие за границы дельты обрезаются до 0/100", async () => {
    const db = makeTestDb();
    startGame(db, 1, "ready");
    submitDigital(db);

    const roundJson = JSON.stringify({
      monthSummary: "Экстремальные сдвиги.",
      countryChanges: { economy: 100, trust: -100 },
      ministryChanges: {
        digital: { metrics: { x: 100 }, reputation: 100 },
        health: { reputation: -100 },
      },
      politicalCapitalChanges: {},
      rating: [],
    });
    const provider = new MockProvider([roundJson]);
    await processRound(db, provider, TEST_CONFIG);

    const game = getGame(db);
    expect(game.country.metrics.economy).toBe(100);
    expect(game.country.metrics.trust).toBe(0);
    expect(getMinistry(db, "digital")!.state.metrics.x).toBe(100);
    expect(getMinistry(db, "digital")!.state.reputation).toBe(100);
    expect(getMinistry(db, "health")!.state.reputation).toBe(0);
  });
});

describe("processRound — политкапитал не уходит в минус", () => {
  it("отрицательная дельта клампится к 0, а не в минус", async () => {
    const db = makeTestDb();
    startGame(db, 1, "ready");
    submitDigital(db);

    const roundJson = JSON.stringify({
      monthSummary: "Провал команды.",
      politicalCapitalChanges: { digital: -50, health: -3 },
      rating: [],
    });
    await processRound(db, new MockProvider([roundJson]), TEST_CONFIG);

    // Оба стартовали с 0; отрицательные дельты не создают отрицательный капитал.
    expect(capital(db, "p-digital")).toBe(0);
    expect(capital(db, "p-health")).toBe(0);
  });

  it("после обнуления капитал накапливается от 0, а не от «долга»", async () => {
    const db = makeTestDb();
    startGame(db, 1, "ready");
    // Стартовый капитал digital = 10.
    db.prepare("UPDATE political_capital SET value = 10 WHERE minister_id = 'p-digital'").run();
    submitDigital(db);

    // Раунд 1: -50 → должно упасть до 0 (а не до -40).
    await processRound(
      db,
      new MockProvider([
        JSON.stringify({ monthSummary: "р1", politicalCapitalChanges: { digital: -50 }, rating: [] }),
      ]),
      TEST_CONFIG,
    );
    expect(capital(db, "p-digital")).toBe(0);

    // Раунд 2: +7 → капитал 7 (накопление от 0, не «погашение долга -40»).
    submitDigital(db, 2);
    db.prepare("UPDATE rounds SET status = 'ready' WHERE round_number = 2").run();
    await processRound(
      db,
      new MockProvider([
        JSON.stringify({ monthSummary: "р2", politicalCapitalChanges: { digital: 7 }, rating: [] }),
      ]),
      TEST_CONFIG,
    );
    expect(capital(db, "p-digital")).toBe(7);
  });
});

describe("processRound — пересчёт статуса страны", () => {
  it("большой негатив по метрикам сдвигает country.status к худшему", async () => {
    const db = makeTestDb();
    startGame(db, 1, "ready");
    submitDigital(db);
    // стартовый нарративный статус из сида
    expect(getGame(db).country.status).toBe("напряжение");

    const roundJson = JSON.stringify({
      monthSummary: "Катастрофический месяц.",
      countryChanges: {
        economy: -40, trust: -40, quality_of_life: -40, security: -40,
        infrastructure: -40, ecology: -40, international: -40, governance: -40,
      },
      rating: [],
    });
    await processRound(db, new MockProvider([roundJson]), TEST_CONFIG);

    // метрики обрушены → score < 18 → коллапс
    expect(getGame(db).country.status).toBe("коллапс");
  });
});

describe("processRound — технический ход", () => {
  it("живое министерство без решения уходит в промпт как «не предприняло действий»", async () => {
    const db = makeTestDb();
    startGame(db, 1, "ready");
    submitDigital(db); // health решение НЕ подаёт (живой), значит технический ход

    const provider = new MockProvider([
      JSON.stringify({ monthSummary: "ок", rating: [] }),
    ]);
    await processRound(db, provider, TEST_CONFIG);

    const logs = logsByType(db, "process-round");
    expect(logs).toHaveLength(1);
    const finalPrompt = logs[0].final_prompt as string;
    expect(finalPrompt).toContain(TECHNICAL_MOVE);
    expect(finalPrompt).toContain("Минздрав");
  });
});

describe("processRound — бот-ход", () => {
  it("бот-министерство получает сгенерированное решение и участвует в обработке", async () => {
    const db = makeTestDb();
    db.prepare("UPDATE ministries SET is_bot = 1 WHERE id = 'health'").run();
    startGame(db, 1, "ready");
    submitDigital(db);

    const botJson = JSON.stringify({
      mainProblem: "Очереди в больницах",
      action: "Открываем дополнительные смены",
      style: "антикризисно",
      successCriteria: "Очереди сокращаются",
      risk: "Перегрузка персонала",
      publicExplanation: "Объясняем заботой о пациентах",
    });
    const roundJson = JSON.stringify({ monthSummary: "обработано", rating: [] });
    // Порядок вызовов: сначала бот-решение health, затем обработка раунда
    const provider = new MockProvider([botJson, roundJson]);

    await processRound(db, provider, TEST_CONFIG);

    // Бот-решение залогировано и персистировано
    expect(logsByType(db, "bot-decision")).toHaveLength(1);
    const saved = getDecision(db, 1, "health");
    expect(saved?.action).toBe("Открываем дополнительные смены");

    // В финальном промпте обработки виден ход бота
    const finalPrompt = logsByType(db, "process-round")[0].final_prompt as string;
    expect(finalPrompt).toContain("Открываем дополнительные смены");
    expect(finalPrompt).toContain("[бот]");

    expect(getRoundStatus(db, 1)).toBe("processed");
  });
});

describe("processRound — только enabled-министерства", () => {
  it("выключенное министерство не попадает в промпт и не делает технический ход", async () => {
    const db = makeTestDb();
    // Выключаем health из партии; живым остаётся только digital
    db.prepare("UPDATE ministries SET enabled = 0 WHERE id = 'health'").run();
    startGame(db, 1, "ready");
    submitDigital(db);

    const provider = new MockProvider([
      JSON.stringify({ monthSummary: "ок", rating: [] }),
    ]);
    await processRound(db, provider, TEST_CONFIG);

    const finalPrompt = logsByType(db, "process-round")[0].final_prompt as string;
    // digital участвует, health (выключен) — нет
    expect(finalPrompt).toContain("Минцифры");
    expect(finalPrompt).not.toContain("Минздрав");
    expect(getRoundStatus(db, 1)).toBe("processed");
  });
});

describe("processRound — защита от двойного запуска", () => {
  it("раунд в статусе processing → ошибка, без повторного применения", async () => {
    const db = makeTestDb();
    startGame(db, 1, "processing");
    submitDigital(db);

    const provider = new MockProvider([
      JSON.stringify({ monthSummary: "не должно примениться", rating: [] }),
    ]);

    await expect(processRound(db, provider, TEST_CONFIG)).rejects.toThrow(/обрабатывается/);
    expect(provider.calls).toHaveLength(0);
    expect(getRoundStatus(db, 1)).toBe("processing");
    expect(getHistory(db)).toHaveLength(0);
  });
});

describe("processRound — repair", () => {
  it("мусор → repair → валидный ответ применяется", async () => {
    const db = makeTestDb();
    startGame(db, 1, "ready");
    submitDigital(db);

    const goodJson = JSON.stringify({ monthSummary: "починено", rating: [] });
    const provider = new MockProvider(["это не json", goodJson]);

    await processRound(db, provider, TEST_CONFIG);

    expect(getRoundStatus(db, 1)).toBe("processed");
    expect(getHistory(db)).toHaveLength(1);
    // process-round с ошибкой + repair без ошибки
    const pr = logsByType(db, "process-round");
    expect(pr).toHaveLength(1);
    expect(pr[0].error).not.toBeNull();
    const rep = logsByType(db, "repair");
    expect(rep).toHaveLength(1);
    expect(rep[0].error).toBeNull();
  });

  it("оба ответа невалидны → не применяется, статус возвращается в ready, ошибка в логах", async () => {
    const db = makeTestDb();
    startGame(db, 1, "ready");
    submitDigital(db);

    const provider = new MockProvider(["мусор", "{ всё ещё сломано"]);

    await expect(processRound(db, provider, TEST_CONFIG)).rejects.toThrow(/repair/);

    expect(getRoundStatus(db, 1)).toBe("ready");
    expect(getHistory(db)).toHaveLength(0);
    // состояние страны не тронуто
    expect(getGame(db).country.metrics.economy).toBe(52);
    expect(logsByType(db, "process-round")[0].error).not.toBeNull();
    expect(logsByType(db, "repair")[0].error).not.toBeNull();
  });
});
