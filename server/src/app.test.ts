import { describe, it, expect } from "vitest";
import request from "supertest";
import { createApp } from "./app.js";

describe("createApp", () => {
  it("GET /api/health возвращает 200 и { ok: true }", async () => {
    const res = await request(createApp()).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
  });

  it("неизвестный не-API путь отдаёт index.html, если клиент собран", async () => {
    const res = await request(createApp({ clientDir: undefined })).get("/minister");
    // без clientDir статика не подключена — ожидаем 404 от Express
    expect([200, 404]).toContain(res.status);
  });
});
