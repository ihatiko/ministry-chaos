import { describe, it, expect } from "vitest";
import { openDb } from "./connection.js";
import { migrate } from "./migrate.js";

function columnNames(db: ReturnType<typeof openDb>, table: string): string[] {
  const rows = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  return rows.map((r) => r.name);
}

describe("migrate", () => {
  it("на свежей БД создаёт схему и идемпотентен при повторном вызове", () => {
    const db = openDb(":memory:");
    migrate(db);
    migrate(db); // повторный вызов не должен падать
    expect(columnNames(db, "game")).toContain("country_status");
    const v = db.prepare("PRAGMA user_version").get() as { user_version: number };
    expect(v.user_version).toBe(1);
  });

  it("на СТАРОЙ БД без game.country_status добавляет колонку и старые строки читаются с дефолтом", () => {
    const db = openDb(":memory:");
    // «Старая» схема game — без country_status
    db.exec(`
      CREATE TABLE game (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        country_name TEXT NOT NULL,
        status TEXT NOT NULL,
        current_round INTEGER NOT NULL,
        summary TEXT NOT NULL,
        country_metrics TEXT NOT NULL,
        country_problems TEXT NOT NULL,
        country_events TEXT NOT NULL
      );
    `);
    db.prepare(
      `INSERT INTO game (id,country_name,status,current_round,summary,country_metrics,country_problems,country_events)
       VALUES (1,'Старляндия','in_progress',3,'сводка','{}','[]','[]')`,
    ).run();

    expect(columnNames(db, "game")).not.toContain("country_status");

    migrate(db);

    expect(columnNames(db, "game")).toContain("country_status");
    // Старая строка читается, country_status получил дефолт (не падает на NOT NULL)
    const row = db
      .prepare("SELECT country_name, country_status FROM game WHERE id = 1")
      .get() as { country_name: string; country_status: string };
    expect(row.country_name).toBe("Старляндия");
    expect(typeof row.country_status).toBe("string");
    expect(row.country_status.length).toBeGreaterThan(0);
  });
});
