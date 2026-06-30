import { describe, it, expect } from "vitest";
import request from "supertest";
import { createApp } from "./app.js";
import { makeTestDb, TEST_CONFIG } from "./test/helpers.js";

function app() {
  return createApp({ db: makeTestDb(), config: TEST_CONFIG });
}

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
});
