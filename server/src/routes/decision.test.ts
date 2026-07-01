import { describe, it, expect } from "vitest";
import request from "supertest";
import type { DecisionInput } from "@moc/shared";
import { createApp } from "../app.js";
import { makeFullSeedDb, startGame, TEST_CONFIG } from "../test/helpers.js";
import { upsertDecision } from "../game/decision-repo.js";

function makeApp() {
  const db = makeFullSeedDb();
  return { db, app: createApp({ db, config: TEST_CONFIG }) };
}

async function tokenForPin(
  a: ReturnType<typeof createApp>,
  pin: string,
): Promise<string> {
  const res = await request(a).post("/api/auth/login").send({ pin });
  return res.body.token as string;
}

const VALID: DecisionInput = {
  mainProblem: "Хрупкое доверие к госуслугам после утечки данных.",
  action: "Запускаем независимый аудит безопасности.",
  style: "публично",
  successCriteria: "Доверие к цифре +5, ни одного крупного сбоя.",
  risk: "Аудит вскроет ещё дыры и шум усилится.",
  publicExplanation: "Мы открыто признаём сбой и показываем шаги исправления.",
};

describe("GET /api/decision", () => {
  it("без токена → 401", async () => {
    const { app } = makeApp();
    const res = await request(app).get("/api/decision");
    expect(res.status).toBe(401);
  });

  it("в сетапе → decision null, editable false", async () => {
    const { app } = makeApp();
    const token = await tokenForPin(app, "1111");
    const res = await request(app)
      .get("/api/decision")
      .set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.decision).toBeNull();
    expect(res.body.editable).toBe(false);
  });

  it("в боевом режиме без решения → null, editable true", async () => {
    const { db, app } = makeApp();
    startGame(db);
    const token = await tokenForPin(app, "1111");
    const res = await request(app)
      .get("/api/decision")
      .set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.decision).toBeNull();
    expect(res.body.editable).toBe(true);
  });
});

describe("решение во время обработки раунда (status=processing)", () => {
  it("GET /decision → editable false; PUT → 409", async () => {
    const { db, app } = makeApp();
    startGame(db, 1, "processing");
    const token = await tokenForPin(app, "1111");

    const get = await request(app)
      .get("/api/decision")
      .set("Authorization", `Bearer ${token}`);
    expect(get.body.editable).toBe(false);

    const put = await request(app)
      .put("/api/decision")
      .set("Authorization", `Bearer ${token}`)
      .send(VALID);
    expect(put.status).toBe(409);
  });
});

describe("GET /api/decisions/last", () => {
  it("нет обработанных раундов → roundNumber null, entries пустой", async () => {
    const { db, app } = makeApp();
    startGame(db, 1, "collecting");
    const token = await tokenForPin(app, "1111");
    const res = await request(app)
      .get("/api/decisions/last")
      .set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.roundNumber).toBeNull();
    expect(res.body.entries).toEqual([]);
  });

  it("после обработанного раунда отдаёт ходы всех министерств", async () => {
    const { db, app } = makeApp();
    // Раунд 1 обработан, идёт сбор раунда 2.
    db.prepare(
      "INSERT INTO rounds (round_number, status) VALUES (1, 'processed')",
    ).run();
    startGame(db, 2, "collecting");
    upsertDecision(db, 1, "digital", VALID);

    const token = await tokenForPin(app, "1111");
    const res = await request(app)
      .get("/api/decisions/last")
      .set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.roundNumber).toBe(1);

    const digital = res.body.entries.find(
      (e: { ministryId: string }) => e.ministryId === "digital",
    );
    expect(digital.decision.action).toBe(VALID.action);
    // Министерство без хода в раунде 1 → decision null (не раскрываем ничего лишнего).
    const health = res.body.entries.find(
      (e: { ministryId: string }) => e.ministryId === "health",
    );
    expect(health.decision).toBeNull();
  });
});

describe("PUT /api/decision", () => {
  it("валидное решение министром → 200, затем GET возвращает его с editable true", async () => {
    const { db, app } = makeApp();
    startGame(db);
    const token = await tokenForPin(app, "1111");

    const put = await request(app)
      .put("/api/decision")
      .set("Authorization", `Bearer ${token}`)
      .send(VALID);
    expect(put.status).toBe(200);
    expect(put.body.decision.mainProblem).toBe(VALID.mainProblem);
    expect(put.body.decision.style).toBe("публично");
    expect(put.body.decision.roundNumber).toBe(1);
    expect(put.body.decision.submittedAt).toBeTruthy();

    const get = await request(app)
      .get("/api/decision")
      .set("Authorization", `Bearer ${token}`);
    expect(get.body.decision.action).toBe(VALID.action);
    expect(get.body.editable).toBe(true);
  });

  it("короткое текстовое поле → 400 со списком полей", async () => {
    const { db, app } = makeApp();
    startGame(db);
    const token = await tokenForPin(app, "1111");
    const res = await request(app)
      .put("/api/decision")
      .set("Authorization", `Bearer ${token}`)
      .send({ ...VALID, action: "ок" });
    expect(res.status).toBe(400);
    expect(Array.isArray(res.body.fields)).toBe(true);
    expect(res.body.fields.length).toBeGreaterThan(0);
  });

  it("пустое поле → 400", async () => {
    const { db, app } = makeApp();
    startGame(db);
    const token = await tokenForPin(app, "1111");
    const res = await request(app)
      .put("/api/decision")
      .set("Authorization", `Bearer ${token}`)
      .send({ ...VALID, risk: "   " });
    expect(res.status).toBe(400);
  });

  it("невалидный стиль → 400", async () => {
    const { db, app } = makeApp();
    startGame(db);
    const token = await tokenForPin(app, "1111");
    const res = await request(app)
      .put("/api/decision")
      .set("Authorization", `Bearer ${token}`)
      .send({ ...VALID, style: "по-наполеоновски" });
    expect(res.status).toBe(400);
  });

  it("раунд уже обработан → 409", async () => {
    const { db, app } = makeApp();
    startGame(db, 1, "processed");
    const token = await tokenForPin(app, "1111");
    const res = await request(app)
      .put("/api/decision")
      .set("Authorization", `Bearer ${token}`)
      .send(VALID);
    expect(res.status).toBe(409);
  });

  it("игра в сетапе → 409", async () => {
    const { app } = makeApp();
    const token = await tokenForPin(app, "1111");
    const res = await request(app)
      .put("/api/decision")
      .set("Authorization", `Bearer ${token}`)
      .send(VALID);
    expect(res.status).toBe(409);
  });

  it("админ → 403", async () => {
    const { db, app } = makeApp();
    startGame(db);
    const token = await tokenForPin(app, "0000");
    const res = await request(app)
      .put("/api/decision")
      .set("Authorization", `Bearer ${token}`)
      .send(VALID);
    expect(res.status).toBe(403);
  });

  it("повторный PUT обновляет решение и submittedAt", async () => {
    const { db, app } = makeApp();
    startGame(db);
    const token = await tokenForPin(app, "1111");

    const first = await request(app)
      .put("/api/decision")
      .set("Authorization", `Bearer ${token}`)
      .send(VALID);
    const firstAt = first.body.decision.submittedAt as string;

    await new Promise((r) => setTimeout(r, 5));

    const second = await request(app)
      .put("/api/decision")
      .set("Authorization", `Bearer ${token}`)
      .send({ ...VALID, action: "Полностью меняем план действий на месяц." });
    expect(second.status).toBe(200);
    expect(second.body.decision.action).toBe(
      "Полностью меняем план действий на месяц.",
    );
    expect(
      new Date(second.body.decision.submittedAt).getTime(),
    ).toBeGreaterThanOrEqual(new Date(firstAt).getTime());
  });
});
