import { describe, it, expect } from "vitest";
import request from "supertest";
import type { Express } from "express";
import type Database from "better-sqlite3";
import { createApp } from "../app.js";
import { makeTestDb, TEST_CONFIG } from "../test/helpers.js";
import { MockProvider } from "../llm/mock.js";
import type { LlmProvider } from "../llm/provider.js";
import { getGame } from "../game/game-repo.js";

const VALID_FINAL = {
  countryOutcome: "успех",
  primeMinister: { ministryId: "digital", reason: "вытащил страну" },
  mostUsefulMinister: { ministryId: "digital", reason: "польза" },
  mostDangerousMinister: { ministryId: "health", reason: "опасность" },
  chaosSource: { ministryId: "health", reason: "хаос" },
  bestCrisisManager: { ministryId: "digital", reason: "кризисы" },
  yearReview: "Итоговый разбор года.",
};

function makeApp(provider?: LlmProvider): { db: Database.Database; app: Express } {
  const db = makeTestDb();
  return { db, app: createApp({ db, config: TEST_CONFIG, provider }) };
}

function readyForFinal(db: Database.Database, round = 12, status = "processed"): void {
  db.prepare("UPDATE game SET status = 'in_progress', current_round = ? WHERE id = 1").run(round);
  db.prepare(
    "INSERT INTO rounds (round_number, status) VALUES (?, ?) " +
      "ON CONFLICT(round_number) DO UPDATE SET status = excluded.status",
  ).run(round, status);
}

async function tokenForPin(app: Express, pin: string): Promise<string> {
  const res = await request(app).post("/api/auth/login").send({ pin });
  return res.body.token as string;
}

describe("POST /api/admin/finalize", () => {
  it("гард requireAdmin: министр (1111) → 403", async () => {
    const { db, app } = makeApp(new MockProvider([JSON.stringify(VALID_FINAL)]));
    readyForFinal(db);
    const token = await tokenForPin(app, "1111");
    const res = await request(app)
      .post("/api/admin/finalize")
      .set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(403);
  });

  it("игра не готова к финалу → 409", async () => {
    const { db, app } = makeApp(new MockProvider([JSON.stringify(VALID_FINAL)]));
    readyForFinal(db, 12, "ready"); // 12-й ещё не обработан
    const token = await tokenForPin(app, "0000");
    const res = await request(app)
      .post("/api/admin/finalize")
      .set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(409);
    expect(res.body.error).toBeTruthy();
  });

  it("валидный отчёт → 200 {report}, игра finalized", async () => {
    const { db, app } = makeApp(new MockProvider([JSON.stringify(VALID_FINAL)]));
    readyForFinal(db);
    const token = await tokenForPin(app, "0000");
    const res = await request(app)
      .post("/api/admin/finalize")
      .set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.report.primeMinister.ministryId).toBe("digital");
    expect(getGame(db).gameStatus).toBe("finalized");
  });

  it("повторная финализация → 409", async () => {
    const { db, app } = makeApp(new MockProvider([JSON.stringify(VALID_FINAL)]));
    readyForFinal(db);
    const token = await tokenForPin(app, "0000");
    await request(app).post("/api/admin/finalize").set("Authorization", `Bearer ${token}`);
    const again = await request(app)
      .post("/api/admin/finalize")
      .set("Authorization", `Bearer ${token}`);
    expect(again.status).toBe(409);
  });

  it("невалидный ответ модели → 422 retriable, игра не финализирована", async () => {
    const { db, app } = makeApp(new MockProvider(["мусор", "{ сломано"]));
    readyForFinal(db);
    const token = await tokenForPin(app, "0000");
    const res = await request(app)
      .post("/api/admin/finalize")
      .set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(422);
    expect(res.body.retriable).toBe(true);
    expect(getGame(db).gameStatus).toBe("in_progress");
  });

  it("сетевая ошибка провайдера → 502 retriable", async () => {
    const throwing: LlmProvider = {
      async complete() {
        throw new Error("fetch failed: ECONNREFUSED");
      },
    };
    const { db, app } = makeApp(throwing);
    readyForFinal(db);
    const token = await tokenForPin(app, "0000");
    const res = await request(app)
      .post("/api/admin/finalize")
      .set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(502);
    expect(res.body.retriable).toBe(true);
    expect(res.body.error).toContain("языковой модели");
  });
});

describe("GET /api/final", () => {
  it("до финализации → 404", async () => {
    const { db, app } = makeApp();
    readyForFinal(db);
    const token = await tokenForPin(app, "1111");
    const res = await request(app)
      .get("/api/final")
      .set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(404);
    expect(res.body.error).toBe("Игра не финализирована");
  });

  it("после финализации → 200 с отчётом (доступно министру)", async () => {
    const { db, app } = makeApp(new MockProvider([JSON.stringify(VALID_FINAL)]));
    readyForFinal(db);
    const admin = await tokenForPin(app, "0000");
    await request(app).post("/api/admin/finalize").set("Authorization", `Bearer ${admin}`);

    const minister = await tokenForPin(app, "1111");
    const res = await request(app)
      .get("/api/final")
      .set("Authorization", `Bearer ${minister}`);
    expect(res.status).toBe(200);
    expect(res.body.report.countryOutcome).toBe("успех");
    expect(res.body.report.yearReview).toBeTruthy();
  });

  it("без токена → 401", async () => {
    const { app } = makeApp();
    const res = await request(app).get("/api/final");
    expect(res.status).toBe(401);
  });
});
