import { describe, it, expect } from "vitest";
import {
  BOT_DECISION_SCHEMA_DOC,
  buildRepairMessages,
  parseBotDecision,
  parseRoundResult,
} from "./schemas.js";

const VALID_ROUND = JSON.stringify({
  monthSummary: "Месяц прошёл напряжённо.",
  countryChanges: { economy: 3 },
  ministryChanges: { digital: { reputation: 4 } },
  politicalCapitalChanges: { digital: 5 },
  rating: [{ ministryId: "digital", note: "сильно" }],
});

describe("RoundResultSchema", () => {
  it("валидный ответ парсится, опущенные коллекции получают дефолты", () => {
    const r = parseRoundResult(VALID_ROUND);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.monthSummary).toBe("Месяц прошёл напряжённо.");
      expect(r.value.newCountryProblems).toEqual([]);
      expect(r.value.hiddenConsequences).toEqual([]);
      expect(r.value.externalEvent).toBe("");
    }
  });

  it("не-JSON → ошибка", () => {
    const r = parseRoundResult("это не json");
    expect(r.ok).toBe(false);
  });

  it("без обязательного monthSummary → ошибка", () => {
    const r = parseRoundResult(JSON.stringify({ countryChanges: { economy: 1 } }));
    expect(r.ok).toBe(false);
  });
});

describe("BotDecisionSchema", () => {
  it("валидное бот-решение парсится", () => {
    const r = parseBotDecision(
      JSON.stringify({
        mainProblem: "Очереди в больницах",
        action: "Открываем доп. смены",
        style: "антикризисно",
        successCriteria: "Очереди сокращаются",
        risk: "Перегрузка персонала",
        publicExplanation: "Объясняем заботой о пациентах",
      }),
    );
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.style).toBe("антикризисно");
  });

  it("недопустимый стиль → ошибка", () => {
    const r = parseBotDecision(
      JSON.stringify({
        mainProblem: "x",
        action: "y",
        style: "лениво",
        successCriteria: "z",
        risk: "r",
        publicExplanation: "p",
      }),
    );
    expect(r.ok).toBe(false);
  });
});

describe("buildRepairMessages", () => {
  it("содержит схему, сырой ответ и ошибку", () => {
    const msgs = buildRepairMessages("сырой ответ", BOT_DECISION_SCHEMA_DOC, "ошибка X");
    expect(msgs).toHaveLength(2);
    const joined = msgs.map((m) => m.content).join("\n");
    expect(joined).toContain("сырой ответ");
    expect(joined).toContain("ошибка X");
    expect(joined).toContain("mainProblem");
  });
});
