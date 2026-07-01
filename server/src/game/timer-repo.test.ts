import { describe, it, expect, beforeEach } from "vitest";
import { openDb } from "../db/connection.js";
import { migrate } from "../db/migrate.js";
import { seedDatabase } from "../seed.js";
import type { SeedData } from "@moc/shared";
import {
  getRoundDeadline,
  getTurnSeconds,
  openRoundDeadline,
  setTurnSeconds,
  turnMinutesToSeconds,
} from "./timer-repo.js";

const SEED: SeedData = {
  country: {
    name: "Т", status: "стабильность", summary: "с",
    metrics: { economy: 50, trust: 50, quality_of_life: 50, security: 50,
      infrastructure: 50, ecology: 50, international: 50, governance: 50 },
    problems: [],
  },
  ministries: [
    { id: "digital", name: "Минцифры", description: "о", metrics: { x: 40 },
      strengths: [], problems: [] },
  ],
  users: [
    { id: "admin", name: "В", pin: "0000", role: "admin", ministryId: null },
  ],
};

describe("timer-repo", () => {
  let db: ReturnType<typeof openDb>;
  beforeEach(() => {
    db = openDb(":memory:");
    migrate(db);
    seedDatabase(db, SEED);
  });

  it("getTurnSeconds по умолчанию 900 (15 минут)", () => {
    expect(getTurnSeconds(db)).toBe(900);
  });

  it("setTurnSeconds сохраняет и клэмпит диапазон 60..86400", () => {
    setTurnSeconds(db, 300);
    expect(getTurnSeconds(db)).toBe(300);
    setTurnSeconds(db, 5); // ниже минимума
    expect(getTurnSeconds(db)).toBe(60);
    setTurnSeconds(db, 999999); // выше максимума
    expect(getTurnSeconds(db)).toBe(86400);
  });

  it("turnMinutesToSeconds переводит минуты в секунды с клэмпом", () => {
    expect(turnMinutesToSeconds(15)).toBe(900);
    expect(turnMinutesToSeconds(0)).toBe(60); // клэмп снизу
  });

  it("openRoundDeadline ставит дедлайн = now + turn_seconds", () => {
    db.prepare("INSERT INTO rounds (round_number, status) VALUES (1, 'collecting')").run();
    const now = 1_700_000_000_000;
    const deadline = openRoundDeadline(db, 1, now);
    expect(deadline).toBe(new Date(now + 900_000).toISOString());
    expect(getRoundDeadline(db, 1)).toBe(deadline);
  });

  it("openRoundDeadline учитывает изменённое время хода", () => {
    setTurnSeconds(db, 120);
    db.prepare("INSERT INTO rounds (round_number, status) VALUES (2, 'collecting')").run();
    const now = 1_700_000_000_000;
    expect(openRoundDeadline(db, 2, now)).toBe(
      new Date(now + 120_000).toISOString(),
    );
  });

  it("getRoundDeadline возвращает null, если дедлайн не задан", () => {
    db.prepare("INSERT INTO rounds (round_number, status) VALUES (3, 'collecting')").run();
    expect(getRoundDeadline(db, 3)).toBeNull();
  });
});
