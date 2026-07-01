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
    // Время на ход (сек) — механика таймера; на старых БД дефолт 900 (15 минут).
    { name: "turn_seconds", ddl: "turn_seconds INTEGER NOT NULL DEFAULT 900" },
    // Число раундов в партии — настраиваемое; на старых БД дефолт 12.
    { name: "total_rounds", ddl: "total_rounds INTEGER NOT NULL DEFAULT 12" },
    // Серьёзность партии (0..100): ниже — абсурднее и смешнее события. Дефолт 60.
    { name: "seriousness", ddl: "seriousness INTEGER NOT NULL DEFAULT 60" },
  ],
  // Дедлайн раунда (ISO-строка) — момент авто-обработки по таймеру; nullable.
  rounds: [{ name: "deadline_at", ddl: "deadline_at TEXT" }],
  // Абсолютный снимок рейтинга (LeaderboardEntry[]) ПОСЛЕ применения раунда —
  // добавлен на этапе 6A; на старых БД достраиваем с дефолтом '[]'.
  round_results: [
    { name: "rating_snapshot", ddl: "rating_snapshot TEXT NOT NULL DEFAULT '[]'" },
  ],
  // Флаг участия министерства в партии — добавлен с расширением пула до 18.
  // На старых БД (8 министерств) достраиваем с дефолтом 1: все имеющиеся остаются в игре.
  ministries: [
    { name: "enabled", ddl: "enabled INTEGER NOT NULL DEFAULT 1" },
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

// Переименования колонок на уже существующих БД (volume переживает рестарт).
// SQLite 3.25+ умеет ALTER TABLE ... RENAME COLUMN, в т.ч. колонку первичного ключа.
const EXPECTED_RENAMES: Array<{ table: string; from: string; to: string }> = [
  // ключ решения = ministryId; раньше колонка называлась minister_id
  { table: "decisions", from: "minister_id", to: "ministry_id" },
];

function ensureRenames(db: Database.Database): void {
  for (const { table, from, to } of EXPECTED_RENAMES) {
    const present = existingColumns(db, table);
    if (present.size === 0) continue; // таблицы нет — SCHEMA_SQL создаст её уже с новым именем
    if (present.has(from) && !present.has(to)) {
      db.exec(`ALTER TABLE ${table} RENAME COLUMN ${from} TO ${to}`);
    }
  }
}

export function migrate(db: Database.Database): void {
  db.exec(SCHEMA_SQL);
  ensureColumns(db);
  ensureRenames(db);
  db.pragma(`user_version = ${SCHEMA_VERSION}`);
}
