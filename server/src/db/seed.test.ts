import { describe, it, expect, beforeEach } from "vitest";
import { openDb } from "./connection.js";
import { migrate } from "./migrate.js";
import { seedDatabase, resetGame } from "../seed.js";
import type { SeedData } from "@moc/shared";

const SEED: SeedData = {
  country: {
    name: "Тестляндия", status: "стабильность", summary: "сводка",
    metrics: { economy: 50, trust: 50, quality_of_life: 50, security: 50,
      infrastructure: 50, ecology: 50, international: 50, governance: 50 },
    problems: [{ id: "c1", text: "проблема" }],
  },
  ministries: [
    { id: "digital", name: "Минцифры", description: "опис", metrics: { x: 40 },
      strengths: ["сила"], problems: [{ id: "d1", text: "p" }] },
  ],
  users: [
    { id: "admin", name: "Ведущий", pin: "0000", role: "admin", ministryId: null },
    { id: "p-digital", name: "Министр", pin: "1111", role: "minister", ministryId: "digital" },
  ],
};

describe("seedDatabase", () => {
  let db: ReturnType<typeof openDb>;
  beforeEach(() => { db = openDb(":memory:"); migrate(db); });

  it("заполняет users, ministries, game, political_capital", () => {
    seedDatabase(db, SEED);
    expect(db.prepare("SELECT COUNT(*) c FROM users").get()).toEqual({ c: 2 });
    expect(db.prepare("SELECT COUNT(*) c FROM ministries").get()).toEqual({ c: 1 });
    const game = db.prepare("SELECT * FROM game WHERE id=1").get() as any;
    expect(game.country_name).toBe("Тестляндия");
    expect(game.status).toBe("setup");
    expect(game.country_status).toBe("стабильность");
    expect(game.current_round).toBe(0);
    const cap = db.prepare("SELECT value FROM political_capital WHERE minister_id='p-digital'").get() as any;
    expect(cap.value).toBe(0);
  });

  it("привязывает министра к министерству", () => {
    seedDatabase(db, SEED);
    const m = db.prepare("SELECT player_id FROM ministries WHERE id='digital'").get() as any;
    expect(m.player_id).toBe("p-digital");
  });

  it("enabled: по умолчанию 1, а enabled:false → 0", () => {
    const seed: SeedData = {
      ...SEED,
      ministries: [
        { id: "digital", name: "Минцифры", description: "опис", metrics: { x: 40 },
          strengths: ["сила"], problems: [{ id: "d1", text: "p" }] },
        { id: "finance", name: "Минфин", description: "опис", enabled: false, metrics: { y: 49 },
          strengths: ["фонд"], problems: [{ id: "fi1", text: "p" }] },
      ],
    };
    seedDatabase(db, seed);
    const digital = db.prepare("SELECT enabled FROM ministries WHERE id='digital'").get() as any;
    const finance = db.prepare("SELECT enabled FROM ministries WHERE id='finance'").get() as any;
    expect(digital.enabled).toBe(1);
    expect(finance.enabled).toBe(0);
  });

  it("resetGame возвращает страну к сиду, но сохраняет логи", () => {
    seedDatabase(db, SEED);
    db.prepare("INSERT INTO llm_logs (created_at,type) VALUES ('t','process')").run();
    db.prepare("UPDATE game SET status='in_progress', country_status='коллапс', current_round=5 WHERE id=1").run();
    db.prepare("INSERT INTO rounds (round_number,status) VALUES (1,'processed')").run();
    resetGame(db, SEED);
    const game = db.prepare("SELECT status,country_status,current_round FROM game WHERE id=1").get() as any;
    expect(game.status).toBe("setup");
    expect(game.country_status).toBe("стабильность");
    expect(game.current_round).toBe(0);
    expect(db.prepare("SELECT COUNT(*) c FROM rounds").get()).toEqual({ c: 0 });
    expect(db.prepare("SELECT COUNT(*) c FROM llm_logs").get()).toEqual({ c: 1 });
  });
});
