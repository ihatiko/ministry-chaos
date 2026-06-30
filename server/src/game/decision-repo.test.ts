import { describe, it, expect } from "vitest";
import type { DecisionInput } from "@moc/shared";
import { makeTestDb } from "../test/helpers.js";
import {
  getDecision,
  getDecisionsForRound,
  recomputeRoundReadiness,
  upsertDecision,
} from "./decision-repo.js";

const INPUT: DecisionInput = {
  mainProblem: "Хрупкое доверие к госуслугам после утечки данных.",
  action: "Запускаем независимый аудит безопасности.",
  style: "публично",
  successCriteria: "Доверие к цифре +5, ни одного крупного сбоя.",
  risk: "Аудит вскроет ещё дыры и шум усилится.",
  publicExplanation: "Мы открыто признаём сбой и показываем шаги исправления.",
};

describe("decision-repo", () => {
  it("getDecision без записи → null", () => {
    const db = makeTestDb();
    expect(getDecision(db, 1, "digital")).toBeNull();
  });

  it("upsert вставляет решение и проставляет submittedAt", () => {
    const db = makeTestDb();
    const saved = upsertDecision(db, 1, "digital", INPUT);
    expect(saved.roundNumber).toBe(1);
    expect(saved.ministerId).toBe("digital");
    expect(saved.mainProblem).toBe(INPUT.mainProblem);
    expect(saved.style).toBe("публично");
    expect(saved.submittedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);

    const fetched = getDecision(db, 1, "digital");
    expect(fetched).toEqual(saved);
  });

  it("upsert обновляет существующее решение (ON CONFLICT)", () => {
    const db = makeTestDb();
    const first = upsertDecision(db, 1, "digital", INPUT);
    const second = upsertDecision(db, 1, "digital", {
      ...INPUT,
      action: "Меняем курс: вводим публичную панель статусов.",
      style: "системно",
    });
    expect(second.action).toBe("Меняем курс: вводим публичную панель статусов.");
    expect(second.style).toBe("системно");

    // запись по-прежнему одна
    const all = getDecisionsForRound(db, 1);
    expect(all).toHaveLength(1);
    expect(all[0].action).toBe(second.action);
    void first;
  });

  it("getDecisionsForRound возвращает решения только нужного раунда", () => {
    const db = makeTestDb();
    upsertDecision(db, 1, "digital", INPUT);
    upsertDecision(db, 1, "health", INPUT);
    upsertDecision(db, 2, "digital", INPUT);

    const round1 = getDecisionsForRound(db, 1);
    expect(round1).toHaveLength(2);
    expect(round1.map((d) => d.ministerId).sort()).toEqual(["digital", "health"]);
  });

  it("§6.2: раунд переходит в 'ready', когда все живые министры сдали", () => {
    const db = makeTestDb();
    db.prepare("INSERT INTO rounds (round_number, status) VALUES (1, 'collecting')").run();
    // оставляем живыми только digital и health, остальные — боты (не считаются)
    db.prepare("UPDATE ministries SET is_bot = 1").run();
    db.prepare("UPDATE ministries SET is_bot = 0 WHERE id IN ('digital','health')").run();
    const status = () =>
      (db.prepare("SELECT status FROM rounds WHERE round_number=1").get() as { status: string }).status;

    upsertDecision(db, 1, "digital", INPUT);
    recomputeRoundReadiness(db, 1);
    expect(status()).toBe("collecting"); // health ещё не сдал

    upsertDecision(db, 1, "health", INPUT);
    recomputeRoundReadiness(db, 1);
    expect(status()).toBe("ready"); // все живые сдали

    // обработанный раунд не возвращается в collecting/ready
    db.prepare("UPDATE rounds SET status='processed' WHERE round_number=1").run();
    recomputeRoundReadiness(db, 1);
    expect(status()).toBe("processed");
  });
});
