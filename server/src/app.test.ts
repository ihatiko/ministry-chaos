import { describe, it, expect } from "vitest";
import request from "supertest";
import { createApp } from "./app.js";
import { signToken } from "./auth/jwt.js";
import { makeTestDb, TEST_CONFIG } from "./test/helpers.js";

function app() {
  return createApp({ db: makeTestDb(), config: TEST_CONFIG });
}

const adminToken = () =>
  signToken(
    { sub: "admin", role: "admin", name: "Ведущий", ministryId: null },
    TEST_CONFIG.jwtSecret,
  );

describe("createApp", () => {
  it("GET /api/health возвращает 200 и { ok: true }", async () => {
    const res = await request(app()).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
  });

  it("неизвестный не-API путь без clientDir отдаёт 404", async () => {
    const res = await request(app()).get("/minister");
    expect(res.status).toBe(404);
  });

  it("синхронный throw в обработчике → 500 с generic-телом, без утечки стектрейса", async () => {
    const db = makeTestDb();
    // Портим JSON в БД: getGame() бросит SyntaxError при JSON.parse(country_metrics).
    db.prepare("UPDATE game SET country_metrics = 'НЕ-JSON' WHERE id = 1").run();
    const application = createApp({ db, config: TEST_CONFIG });

    const res = await request(application)
      .get("/api/game")
      .set("Authorization", `Bearer ${adminToken()}`);

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: expect.any(String) });
    // Никаких деталей реализации: ни стека, ни имени класса ошибки, ни имени колонки.
    const serialized = JSON.stringify(res.body) + (res.text ?? "");
    expect(serialized).not.toMatch(/SyntaxError|at Object|country_metrics|\bJSON\b/);
  });

  it("битый JSON в теле запроса → 400 с generic-телом, без стектрейса", async () => {
    const res = await request(app())
      .post("/api/auth/login")
      .set("Content-Type", "application/json")
      .send("{сломанный json");

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: expect.any(String) });
    expect((res.text ?? "") + JSON.stringify(res.body)).not.toMatch(/SyntaxError|at Object/);
  });
});
