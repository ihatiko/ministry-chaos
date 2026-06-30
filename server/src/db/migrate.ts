import type Database from "better-sqlite3";
import { SCHEMA_SQL } from "./schema.js";

// Версия схемы (PRAGMA user_version) — для отслеживания на будущее
const SCHEMA_VERSION = 1;

// Ожидаемые колонки, добавленные после первой версии схемы. Расширяемо:
// при эволюции схемы дописываем сюда новую колонку с её DDL, и migrate()
// до-альтерит существующие БД (volume в docker-compose переживает рестарт).
interface ExpectedColumn {
  name: string;
  // DDL хвост колонки для ALTER TABLE ADD COLUMN (с дефолтом, чтобы NOT NULL
  // не падал на уже существующих строках)
  ddl: string;
}

const EXPECTED_COLUMNS: Record<string, ExpectedColumn[]> = {
  game: [
    { name: "country_status", ddl: "country_status TEXT NOT NULL DEFAULT 'стабильность'" },
  ],
};

function existingColumns(db: Database.Database, table: string): Set<string> {
  const rows = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  return new Set(rows.map((r) => r.name));
}

// Идемпотентно добиваем недостающие колонки на уже существующих таблицах
function ensureColumns(db: Database.Database): void {
  for (const [table, columns] of Object.entries(EXPECTED_COLUMNS)) {
    const present = existingColumns(db, table);
    if (present.size === 0) continue; // таблицы нет — её создаст SCHEMA_SQL заново
    for (const col of columns) {
      if (!present.has(col.name)) {
        db.exec(`ALTER TABLE ${table} ADD COLUMN ${col.ddl}`);
      }
    }
  }
}

export function migrate(db: Database.Database): void {
  db.exec(SCHEMA_SQL);
  ensureColumns(db);
  db.pragma(`user_version = ${SCHEMA_VERSION}`);
}
