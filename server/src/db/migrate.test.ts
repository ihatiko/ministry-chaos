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

  it("на СТАРОЙ БД без ministries.enabled добавляет колонку с дефолтом 1", () => {
    const db = openDb(":memory:");
    // «Старая» схема ministries — без enabled
    db.exec(`
      CREATE TABLE ministries (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT NOT NULL,
        player_id TEXT,
        is_bot INTEGER NOT NULL DEFAULT 0,
        state TEXT NOT NULL
      );
    `);
    db.prepare(
      `INSERT INTO ministries (id,name,description,player_id,is_bot,state)
       VALUES ('digital','Минцифры','опис',NULL,0,'{}')`,
    ).run();

    expect(columnNames(db, "ministries")).not.toContain("enabled");

    migrate(db);

    expect(columnNames(db, "ministries")).toContain("enabled");
    // старое министерство остаётся в игре (enabled=1)
    const row = db
      .prepare("SELECT enabled FROM ministries WHERE id = 'digital'")
      .get() as { enabled: number };
    expect(row.enabled).toBe(1);
  });

  it("на СТАРОЙ БД без round_results.rating_snapshot добавляет колонку с дефолтом '[]'", () => {
    const db = openDb(":memory:");
    // «Старая» схема round_results — без rating_snapshot
    db.exec(`
      CREATE TABLE round_results (
        round_number INTEGER PRIMARY KEY,
        month_summary TEXT NOT NULL,
        external_event TEXT NOT NULL,
        country_changes TEXT NOT NULL,
        ministry_changes TEXT NOT NULL,
        new_country_problems TEXT NOT NULL,
        resolved_country_problems TEXT NOT NULL,
        political_capital_changes TEXT NOT NULL,
        rating TEXT NOT NULL,
        hidden_consequences TEXT NOT NULL
      );
    `);
    db.prepare(
      `INSERT INTO round_results
         (round_number, month_summary, external_event, country_changes, ministry_changes,
          new_country_problems, resolved_country_problems, political_capital_changes,
          rating, hidden_consequences)
       VALUES (1,'сводка','','{}','{}','[]','[]','{}','[]','[]')`,
    ).run();

    expect(columnNames(db, "round_results")).not.toContain("rating_snapshot");

    migrate(db);

    expect(columnNames(db, "round_results")).toContain("rating_snapshot");
    const row = db
      .prepare("SELECT rating_snapshot FROM round_results WHERE round_number = 1")
      .get() as { rating_snapshot: string };
    expect(row.rating_snapshot).toBe("[]");
  });
});
