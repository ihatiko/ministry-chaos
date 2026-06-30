import { describe, it, expect, beforeEach } from "vitest";
import { openDb } from "../db/connection.js";
import { migrate } from "../db/migrate.js";
import { seedDatabase } from "../seed.js";
import { findUserByPin, getUserById } from "./users-repo.js";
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
    { id: "p-digital", name: "Министр цифры", pin: "1111", role: "minister", ministryId: "digital" },
  ],
};

describe("users-repo", () => {
  let db: ReturnType<typeof openDb>;
  beforeEach(() => { db = openDb(":memory:"); migrate(db); seedDatabase(db, SEED); });

  it("findUserByPin находит министра и маппит ministry_id → ministryId", () => {
    const user = findUserByPin(db, "1111");
    expect(user).not.toBeNull();
    expect(user!.id).toBe("p-digital");
    expect(user!.role).toBe("minister");
    expect(user!.ministryId).toBe("digital");
    expect(user!.pin).toBe("1111");
  });

  it("findUserByPin возвращает null для неверного PIN", () => {
    expect(findUserByPin(db, "9999")).toBeNull();
  });

  it("getUserById находит пользователя, у админа ministryId = null", () => {
    const admin = getUserById(db, "admin");
    expect(admin).not.toBeNull();
    expect(admin!.role).toBe("admin");
    expect(admin!.ministryId).toBeNull();
  });

  it("getUserById возвращает null для несуществующего id", () => {
    expect(getUserById(db, "nope")).toBeNull();
  });
});
