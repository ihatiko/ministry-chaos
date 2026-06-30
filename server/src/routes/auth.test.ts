import { describe, it, expect } from "vitest";
import request from "supertest";
import { createApp } from "../app.js";
import { makeTestDb, TEST_CONFIG } from "../test/helpers.js";

function app() {
  return createApp({ db: makeTestDb(), config: TEST_CONFIG });
}

async function loginPin(pin: string) {
  return request(app()).post("/api/auth/login").send({ pin });
}

describe("POST /api/auth/login", () => {
  it("верный PIN министра → 200, token и user без pin", async () => {
    const res = await request(app()).post("/api/auth/login").send({ pin: "1111" });
    expect(res.status).toBe(200);
    expect(typeof res.body.token).toBe("string");
    expect(res.body.token.length).toBeGreaterThan(0);
    expect(res.body.user.role).toBe("minister");
    expect(res.body.user.ministryId).toBe("digital");
    expect(res.body.user).not.toHaveProperty("pin");
  });

  it("неверный PIN → 401 с понятной ошибкой", async () => {
    const res = await request(app()).post("/api/auth/login").send({ pin: "9999" });
    expect(res.status).toBe(401);
    expect(res.body.error).toBe("Неверный PIN");
  });

  it("PIN не утекает в ответе входа", async () => {
    const res = await loginPin("0000");
    expect(JSON.stringify(res.body)).not.toContain("0000");
  });
});

describe("GET /api/auth/me", () => {
  it("без токена → 401", async () => {
    const res = await request(app()).get("/api/auth/me");
    expect(res.status).toBe(401);
  });

  it("с битым токеном → 401", async () => {
    const res = await request(app()).get("/api/auth/me").set("Authorization", "Bearer garbage");
    expect(res.status).toBe(401);
  });

  it("с токеном из login → 200 и тот же пользователь без pin", async () => {
    const a = app();
    const login = await request(a).post("/api/auth/login").send({ pin: "1111" });
    const token = login.body.token as string;
    const res = await request(a).get("/api/auth/me").set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.user.id).toBe("p-digital");
    expect(res.body.user.ministryId).toBe("digital");
    expect(res.body.user).not.toHaveProperty("pin");
  });
});

describe("POST /api/auth/logout", () => {
  it("→ 204", async () => {
    const res = await request(app()).post("/api/auth/logout");
    expect(res.status).toBe(204);
  });
});
