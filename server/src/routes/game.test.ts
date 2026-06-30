import { describe, it, expect } from "vitest";
import request from "supertest";
import { createApp } from "../app.js";
import { makeFullSeedDb, TEST_CONFIG } from "../test/helpers.js";

function app() {
  return createApp({ db: makeFullSeedDb(), config: TEST_CONFIG });
}

async function tokenForPin(a: ReturnType<typeof app>, pin: string): Promise<string> {
  const res = await request(a).post("/api/auth/login").send({ pin });
  return res.body.token as string;
}

describe("GET /api/game", () => {
  it("без токена → 401", async () => {
    const res = await request(app()).get("/api/game");
    expect(res.status).toBe(401);
  });

  it("министр (1111) → 200: страна, 12 министерств, лидерборд из 12 с нулевым капиталом, своё министерство", async () => {
    const a = app();
    const token = await tokenForPin(a, "1111");
    const res = await request(a).get("/api/game").set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.country.name).toBe("Вымышляндия");
    expect(res.body.country.status).toBe("напряжение");
    expect(res.body.ministries).toHaveLength(12);
    expect(res.body.leaderboard).toHaveLength(12);
    expect(res.body.leaderboard.every((e: { capital: number }) => e.capital === 0)).toBe(true);
    expect(res.body.gameStatus).toBe("setup");
    expect(res.body.round.status).toBe("setup");
    expect(res.body.ownMinistry.id).toBe("digital");
  });

  it("админ (0000) → 200, ownMinistry === null", async () => {
    const a = app();
    const token = await tokenForPin(a, "0000");
    const res = await request(a).get("/api/game").set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.ownMinistry).toBeNull();
  });
});

describe("GET /api/ministries/:id", () => {
  it("министр цифры (1111) → своё → 200", async () => {
    const a = app();
    const token = await tokenForPin(a, "1111");
    const res = await request(a)
      .get("/api/ministries/digital")
      .set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.id).toBe("digital");
    expect(res.body.state).toBeDefined();
  });

  it("министр цифры → чужое (health) → 403", async () => {
    const a = app();
    const token = await tokenForPin(a, "1111");
    const res = await request(a)
      .get("/api/ministries/health")
      .set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(403);
  });

  it("админ (0000) → любое → 200", async () => {
    const a = app();
    const token = await tokenForPin(a, "0000");
    const res = await request(a)
      .get("/api/ministries/health")
      .set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.id).toBe("health");
  });

  it("админ → несуществующее → 404", async () => {
    const a = app();
    const token = await tokenForPin(a, "0000");
    const res = await request(a)
      .get("/api/ministries/nope")
      .set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(404);
  });
});

describe("GET /api/history", () => {
  it("раундов ещё нет → 200 и пустой массив", async () => {
    const a = app();
    const token = await tokenForPin(a, "1111");
    const res = await request(a).get("/api/history").set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });
});
