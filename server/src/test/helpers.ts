import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { openDb } from "../db/connection.js";
import { migrate } from "../db/migrate.js";
import { seedDatabase } from "../seed.js";
import type { AppConfig } from "../config.js";
import type { SeedData } from "@moc/shared";

// Сид для тестов: повторяет config/seed.json в нужном объёме (PIN-ы 0000 / 1111 …)
export const TEST_SEED: SeedData = {
  country: {
    name: "Тестляндия", status: "напряжение", summary: "сводка",
    metrics: { economy: 52, trust: 46, quality_of_life: 50, security: 57,
      infrastructure: 42, ecology: 39, international: 51, governance: 48 },
    problems: [{ id: "c1", text: "проблема" }],
  },
  ministries: [
    { id: "digital", name: "Минцифры", description: "опис", metrics: { x: 48 },
      strengths: ["сила"], problems: [{ id: "d1", text: "p" }] },
    { id: "health", name: "Минздрав", description: "опис", metrics: { x: 44 },
      strengths: ["сила"], problems: [{ id: "h1", text: "p" }] },
  ],
  users: [
    { id: "admin", name: "Ведущий", pin: "0000", role: "admin", ministryId: null },
    { id: "p-digital", name: "Министр цифры", pin: "1111", role: "minister", ministryId: "digital" },
    { id: "p-health", name: "Министр здравоохранения", pin: "2222", role: "minister", ministryId: "health" },
  ],
};

export const TEST_CONFIG: AppConfig = {
  port: 3000,
  dbPath: ":memory:",
  jwtSecret: "test-secret",
  llmProvider: "deepseek",
  deepseekApiKey: "",
  deepseekModel: "deepseek-v4-flash",
  decisionMinLength: 10,
};

// Свежая in-memory БД с миграцией и сидом — для каждого теста
export function makeTestDb(): ReturnType<typeof openDb> {
  const db = openDb(":memory:");
  migrate(db);
  seedDatabase(db, TEST_SEED);
  return db;
}

// Полный боевой сид (config/seed.json): 12 министерств + 12 министров + ведущий.
// Нужен тестам состояния (карта города, лидерборд на 12 строк).
export function loadFullSeed(): SeedData {
  const here = dirname(fileURLToPath(import.meta.url));
  const path = resolve(here, "../../../config/seed.json");
  return JSON.parse(readFileSync(path, "utf-8")) as SeedData;
}

export function makeFullSeedDb(): ReturnType<typeof openDb> {
  const db = openDb(":memory:");
  migrate(db);
  seedDatabase(db, loadFullSeed());
  return db;
}

// Переводит игру из сетапа в боевой режим: статус in_progress, текущий раунд + его статус.
export function startGame(
  db: ReturnType<typeof openDb>,
  round = 1,
  roundStatus = "collecting",
): void {
  db.prepare("UPDATE game SET status = 'in_progress', current_round = ? WHERE id = 1").run(round);
  db.prepare(
    "INSERT INTO rounds (round_number, status) VALUES (?, ?) " +
      "ON CONFLICT(round_number) DO UPDATE SET status = excluded.status",
  ).run(round, roundStatus);
}
