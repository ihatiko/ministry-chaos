import { describe, it, expect } from "vitest";
import request from "supertest";
import type { Express } from "express";
import type Database from "better-sqlite3";
import type { AdminSetupInput, AdminSetupView, AdminRoundView } from "@moc/shared";
import { createApp } from "../app.js";
import {
  makeFullSeedDb,
  makeTestDb,
  startGame,
  TEST_CONFIG,
} from "../test/helpers.js";
import { MockProvider } from "../llm/mock.js";
import type { LlmProvider } from "../llm/provider.js";
import { getGame, getMinistry, getRoundStatus } from "../game/game-repo.js";
import { upsertDecision } from "../game/decision-repo.js";

function makeFullApp(provider?: LlmProvider): {
  db: Database.Database;
  app: Express;
} {
  const db = makeFullSeedDb();
  return { db, app: createApp({ db, config: TEST_CONFIG, provider }) };
}

function makeSmallApp(provider?: LlmProvider): {
  db: Database.Database;
  app: Express;
} {
  const db = makeTestDb();
  return { db, app: createApp({ db, config: TEST_CONFIG, provider }) };
}

async function tokenForPin(app: Express, pin: string): Promise<string> {
  const res = await request(app).post("/api/auth/login").send({ pin });
  return res.body.token as string;
}

// Конвертирует текущий вид настройки в полезную нагрузку PUT
function toInput(view: AdminSetupView): AdminSetupInput {
  return {
    countryName: view.countryName,
    countrySummary: view.countrySummary,
    ministries: view.ministries.map((m) => ({
      id: m.id,
      isBot: m.isBot,
      enabled: m.enabled,
      name: m.name,
      playerName: m.playerName,
      pin: m.pin,
    })),
  };
}

const VALID_ROUND = JSON.stringify({ monthSummary: "месяц прошёл", rating: [] });

describe("admin — гард requireAdmin", () => {
  it("министр (1111) на /api/admin/setup → 403", async () => {
    const { app } = makeFullApp();
    const token = await tokenForPin(app, "1111");
    const res = await request(app)
      .get("/api/admin/setup")
      .set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(403);
  });

  it("без токена → 401", async () => {
    const { app } = makeFullApp();
    const res = await request(app).get("/api/admin/setup");
    expect(res.status).toBe(401);
  });

  it("админ (0000) → 200", async () => {
    const { app } = makeFullApp();
    const token = await tokenForPin(app, "0000");
    const res = await request(app)
      .get("/api/admin/setup")
      .set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
  });
});

describe("GET /api/admin/setup", () => {
  it("возвращает страну и весь пул из 18 министерств (8 включены по умолчанию)", async () => {
    const { app } = makeFullApp();
    const token = await tokenForPin(app, "0000");
    const res = await request(app)
      .get("/api/admin/setup")
      .set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    const view = res.body as AdminSetupView;
    expect(view.countryName).toBeTruthy();
    expect(view.ministries).toHaveLength(18);
    for (const m of view.ministries) {
      expect(m.name).toBeTruthy();
      expect(m.pin).toBeTruthy();
      expect(typeof m.isBot).toBe("boolean");
      expect(typeof m.enabled).toBe("boolean");
    }
    // по умолчанию включены ровно 8 министерств из ТЗ
    expect(view.ministries.filter((m) => m.enabled)).toHaveLength(8);
  });
});

describe("PUT /api/admin/setup", () => {
  it("в setup меняет страну, имя игрока, PIN и переключает министерство в бота", async () => {
    const { db, app } = makeFullApp();
    const token = await tokenForPin(app, "0000");
    const get = await request(app)
      .get("/api/admin/setup")
      .set("Authorization", `Bearer ${token}`);
    const input = toInput(get.body as AdminSetupView);

    input.countryName = "Новляндия";
    const digital = input.ministries.find((m) => m.id === "digital")!;
    digital.playerName = "Новый Министр";
    digital.pin = "4321";
    const health = input.ministries.find((m) => m.id === "health")!;
    health.isBot = true;

    const put = await request(app)
      .put("/api/admin/setup")
      .set("Authorization", `Bearer ${token}`)
      .send(input);
    expect(put.status).toBe(200);

    expect(getGame(db).country.name).toBe("Новляндия");

    // health стал ботом, но player_id сохранён
    const healthM = getMinistry(db, "health")!;
    expect(healthM.isBot).toBe(true);
    expect(healthM.playerId).not.toBeNull();

    // PIN цифрового изменён: новый работает, старый — нет
    const login = await request(app).post("/api/auth/login").send({ pin: "4321" });
    expect(login.status).toBe(200);
    expect(login.body.user.name).toBe("Новый Министр");
    const old = await request(app).post("/api/auth/login").send({ pin: "1111" });
    expect(old.status).toBe(401);
  });

  it("в in_progress → 409", async () => {
    const { db, app } = makeFullApp();
    startGame(db);
    const token = await tokenForPin(app, "0000");
    const get = await request(app)
      .get("/api/admin/setup")
      .set("Authorization", `Bearer ${token}`);
    const res = await request(app)
      .put("/api/admin/setup")
      .set("Authorization", `Bearer ${token}`)
      .send(toInput(get.body as AdminSetupView));
    expect(res.status).toBe(409);
  });

  it("дубль PIN → 400", async () => {
    const { app } = makeFullApp();
    const token = await tokenForPin(app, "0000");
    const get = await request(app)
      .get("/api/admin/setup")
      .set("Authorization", `Bearer ${token}`);
    const input = toInput(get.body as AdminSetupView);
    input.ministries[0].pin = "9999";
    input.ministries[1].pin = "9999";
    const res = await request(app)
      .put("/api/admin/setup")
      .set("Authorization", `Bearer ${token}`)
      .send(input);
    expect(res.status).toBe(400);
    expect(Array.isArray(res.body.fields)).toBe(true);
  });

  it("ноль живых среди включённых → 400", async () => {
    const { app } = makeFullApp();
    const token = await tokenForPin(app, "0000");
    const get = await request(app)
      .get("/api/admin/setup")
      .set("Authorization", `Bearer ${token}`);
    const input = toInput(get.body as AdminSetupView);
    for (const m of input.ministries) m.isBot = true;
    const res = await request(app)
      .put("/api/admin/setup")
      .set("Authorization", `Bearer ${token}`)
      .send(input);
    expect(res.status).toBe(400);
    expect(res.body.fields.join(" ")).toMatch(/живой/);
  });

  it("выключает министерство (enabled=false) — оно пропадает из игрового состояния", async () => {
    const { db, app } = makeFullApp();
    const token = await tokenForPin(app, "0000");
    const get = await request(app)
      .get("/api/admin/setup")
      .set("Authorization", `Bearer ${token}`);
    const input = toInput(get.body as AdminSetupView);
    // Выключаем health (был включён по умолчанию)
    input.ministries.find((m) => m.id === "health")!.enabled = false;

    const put = await request(app)
      .put("/api/admin/setup")
      .set("Authorization", `Bearer ${token}`)
      .send(input);
    expect(put.status).toBe(200);
    expect(getMinistry(db, "health")!.enabled).toBe(false);

    // в setup всё ещё 18, но включённых теперь 7
    const view = put.body as AdminSetupView;
    expect(view.ministries.filter((m) => m.enabled)).toHaveLength(7);
  });

  it("включает выключенное министерство (finance) с живым министром", async () => {
    const { db, app } = makeFullApp();
    const token = await tokenForPin(app, "0000");
    const get = await request(app)
      .get("/api/admin/setup")
      .set("Authorization", `Bearer ${token}`);
    const input = toInput(get.body as AdminSetupView);
    const finance = input.ministries.find((m) => m.id === "finance")!;
    finance.enabled = true;
    finance.isBot = false;

    const put = await request(app)
      .put("/api/admin/setup")
      .set("Authorization", `Bearer ${token}`)
      .send(input);
    expect(put.status).toBe(200);
    expect(getMinistry(db, "finance")!.enabled).toBe(true);
    expect((put.body as AdminSetupView).ministries.filter((m) => m.enabled)).toHaveLength(9);
  });

  it("меньше 2 включённых министерств → 400", async () => {
    const { app } = makeFullApp();
    const token = await tokenForPin(app, "0000");
    const get = await request(app)
      .get("/api/admin/setup")
      .set("Authorization", `Bearer ${token}`);
    const input = toInput(get.body as AdminSetupView);
    // оставляем включённым только digital
    for (const m of input.ministries) m.enabled = m.id === "digital";
    const res = await request(app)
      .put("/api/admin/setup")
      .set("Authorization", `Bearer ${token}`)
      .send(input);
    expect(res.status).toBe(400);
    expect(res.body.fields.join(" ")).toMatch(/минимум 2/);
  });
});

describe("POST /api/admin/start", () => {
  it("setup → in_progress, раунд 1 создан", async () => {
    const { db, app } = makeFullApp();
    const token = await tokenForPin(app, "0000");
    const res = await request(app)
      .post("/api/admin/start")
      .set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(getGame(db).gameStatus).toBe("in_progress");
    expect(getGame(db).currentRound).toBe(1);
    expect(getRoundStatus(db, 1)).toBe("collecting");
  });

  it("повторный start → 409", async () => {
    const { app } = makeFullApp();
    const token = await tokenForPin(app, "0000");
    await request(app)
      .post("/api/admin/start")
      .set("Authorization", `Bearer ${token}`);
    const again = await request(app)
      .post("/api/admin/start")
      .set("Authorization", `Bearer ${token}`);
    expect(again.status).toBe(409);
  });
});

describe("POST /api/admin/process-round", () => {
  it("валидный ответ LLM → 200, раунд обработан, создан следующий", async () => {
    const { db, app } = makeSmallApp(new MockProvider([VALID_ROUND]));
    startGame(db, 1, "ready");
    upsertDecision(db, 1, "digital", {
      mainProblem: "Госуслуги ломаются и бьют по доверию.",
      action: "Запускаем аудит и панель статусов.",
      style: "публично",
      successCriteria: "Доверие к цифре растёт без сбоев.",
      risk: "Аудит вскроет новые дыры.",
      publicExplanation: "Открыто признаём сбои и чиним.",
    });
    const token = await tokenForPin(app, "0000");
    const res = await request(app)
      .post("/api/admin/process-round")
      .set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(res.body.round).toBe(1);
    expect(getRoundStatus(db, 1)).toBe("processed");
    expect(getRoundStatus(db, 2)).toBe("collecting");
  });

  it("мусор + мусор → 422 retriable, статус раунда ready, состояние цело", async () => {
    const { db, app } = makeSmallApp(new MockProvider(["мусор", "{ сломано"]));
    startGame(db, 1, "ready");
    const economyBefore = getGame(db).country.metrics.economy;
    const token = await tokenForPin(app, "0000");
    const res = await request(app)
      .post("/api/admin/process-round")
      .set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(422);
    expect(res.body.retriable).toBe(true);
    expect(res.body.error).toBeTruthy();
    expect(getRoundStatus(db, 1)).toBe("ready");
    expect(getGame(db).country.metrics.economy).toBe(economyBefore);
  });

  it("двойной запуск: раунд в processing → 422", async () => {
    const { db, app } = makeSmallApp(new MockProvider([VALID_ROUND]));
    startGame(db, 1, "processing");
    const token = await tokenForPin(app, "0000");
    const res = await request(app)
      .post("/api/admin/process-round")
      .set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(422);
    expect(getRoundStatus(db, 1)).toBe("processing");
  });

  it("в setup → 409", async () => {
    const { app } = makeSmallApp(new MockProvider([VALID_ROUND]));
    const token = await tokenForPin(app, "0000");
    const res = await request(app)
      .post("/api/admin/process-round")
      .set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(409);
  });

  it("провайдер бросил сетевую ошибку → 502 retriable, состояние цело", async () => {
    const throwing: LlmProvider = {
      async complete() {
        throw new Error("fetch failed: ECONNREFUSED 1.2.3.4:443");
      },
    };
    const { db, app } = makeSmallApp(throwing);
    startGame(db, 1, "ready");
    const economyBefore = getGame(db).country.metrics.economy;
    const token = await tokenForPin(app, "0000");
    const res = await request(app)
      .post("/api/admin/process-round")
      .set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(502);
    expect(res.body.retriable).toBe(true);
    expect(res.body.error).toContain("языковой модели");
    // состояние страны не тронуто, раунд возвращён в 'ready' — можно повторить
    expect(getGame(db).country.metrics.economy).toBe(economyBefore);
    expect(getRoundStatus(db, 1)).toBe("ready");
  });
});

describe("POST /api/admin/reset", () => {
  it("возвращает игру в setup, страну/капитал из сида, логи llm_logs сохраняет", async () => {
    const { db, app } = makeSmallApp(new MockProvider([VALID_ROUND]));
    startGame(db, 1, "ready");
    const token = await tokenForPin(app, "0000");

    // Обрабатываем раунд → появляются логи и меняется состояние
    await request(app)
      .post("/api/admin/process-round")
      .set("Authorization", `Bearer ${token}`);
    const logsBefore = (
      db.prepare("SELECT COUNT(*) c FROM llm_logs").get() as { c: number }
    ).c;
    expect(logsBefore).toBeGreaterThan(0);

    const res = await request(app)
      .post("/api/admin/reset")
      .set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(getGame(db).gameStatus).toBe("setup");
    // reset грузит боевой config/seed.json (а не TEST_SEED) — это дефолты «из коробки»
    expect(getGame(db).country.name).toBe("Вымышляндия");
    expect(getGame(db).country.metrics.economy).toBe(52);
    // логи сохранены
    const logsAfter = (
      db.prepare("SELECT COUNT(*) c FROM llm_logs").get() as { c: number }
    ).c;
    expect(logsAfter).toBe(logsBefore);
    // раунды очищены
    expect(getRoundStatus(db, 1)).toBeNull();
  });
});

describe("GET /api/admin/round", () => {
  it("показывает, кто сдал решение, а кто нет", async () => {
    const { db, app } = makeFullApp();
    startGame(db);
    upsertDecision(db, 1, "digital", {
      mainProblem: "Проблема цифры подлиннее.",
      action: "Действие цифры подлиннее.",
      style: "системно",
      successCriteria: "Критерий успеха подлиннее.",
      risk: "Риск подлиннее десяти.",
      publicExplanation: "Объяснение обществу подлиннее.",
    });
    const token = await tokenForPin(app, "0000");
    const res = await request(app)
      .get("/api/admin/round")
      .set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    const view = res.body as AdminRoundView;
    expect(view.roundNumber).toBe(1);
    expect(view.submissions).toHaveLength(8);
    const digital = view.submissions.find((s) => s.ministryId === "digital")!;
    expect(digital.submitted).toBe(true);
    expect(digital.decision?.action).toBe("Действие цифры подлиннее.");
    const health = view.submissions.find((s) => s.ministryId === "health")!;
    expect(health.submitted).toBe(false);
    expect(health.decision).toBeNull();
  });
});

describe("GET /api/admin/logs", () => {
  it("после обработанного раунда возвращает непустой список", async () => {
    const { db, app } = makeSmallApp(new MockProvider([VALID_ROUND]));
    startGame(db, 1, "ready");
    const token = await tokenForPin(app, "0000");
    await request(app)
      .post("/api/admin/process-round")
      .set("Authorization", `Bearer ${token}`);
    const res = await request(app)
      .get("/api/admin/logs?limit=50")
      .set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.logs)).toBe(true);
    expect(res.body.logs.length).toBeGreaterThan(0);
    expect(res.body.logs[0].type).toBeTruthy();
  });
});
