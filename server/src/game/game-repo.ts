import type Database from "better-sqlite3";
import type {
  CountryState,
  GameStatus,
  Ministry,
  MinistryState,
  RoundStatus,
} from "@moc/shared";

interface GameRow {
  country_name: string;
  status: string;
  country_status: string;
  current_round: number;
  summary: string;
  country_metrics: string;
  country_problems: string;
  country_events: string;
  total_rounds: number;
  seriousness: number;
}

interface MinistryRow {
  id: string;
  name: string;
  description: string;
  player_id: string | null;
  is_bot: number;
  enabled: number;
  state: string;
}

interface RoundRow {
  status: string;
}

// Безопасный разбор JSON из колонки БД. При штатной записи (везде JSON.stringify)
// недостижимо, но ручная правка/повреждение строки не должны ронять сервер сырым
// SyntaxError по всем эндпоинтам (getGame зовётся повсеместно). Даём понятную
// доменную ошибку; детали значения не утекают — их видит только серверный лог.
function parseJsonColumn<T>(raw: string, field: string): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    throw new Error(`Повреждены данные игры (поле «${field}»)`);
  }
}

export interface GameInfo {
  country: CountryState;
  gameStatus: GameStatus;
  currentRound: number;
  totalRounds: number;
  seriousness: number;
}

// Состояние страны + статус игры из единственной строки game (JSON-поля распарсены)
export function getGame(db: Database.Database): GameInfo {
  const row = db
    .prepare(
      `SELECT country_name, status, country_status, current_round, summary,
              country_metrics, country_problems, country_events, total_rounds,
              seriousness
       FROM game WHERE id = 1`,
    )
    .get() as GameRow | undefined;
  if (!row) {
    throw new Error("Игра не инициализирована (нет строки game)");
  }
  const country: CountryState = {
    name: row.country_name,
    // нарратив страны ('напряжение' и т.п.), отдельно от лайфцикла игры (status)
    status: row.country_status,
    summary: row.summary,
    metrics: parseJsonColumn(row.country_metrics, "country_metrics"),
    problems: parseJsonColumn(row.country_problems, "country_problems"),
    events: parseJsonColumn(row.country_events, "country_events"),
  };
  return {
    country,
    gameStatus: row.status as GameStatus,
    currentRound: row.current_round,
    // total_rounds может отсутствовать на очень старых БД до миграции — дефолт 12.
    totalRounds: row.total_rounds || 12,
    // 0 — валидное значение (максимум абсурда), поэтому проверяем именно на null/undefined.
    seriousness: row.seriousness ?? 60,
  };
}

/** Сохранить число раундов в партии (клэмп 1..36). */
export function setTotalRounds(db: Database.Database, rounds: number): void {
  const clamped = Math.max(1, Math.min(36, Math.round(rounds)));
  db.prepare("UPDATE game SET total_rounds = ? WHERE id = 1").run(clamped);
}

/** Сохранить серьёзность партии (клэмп 0..100). */
export function setSeriousness(db: Database.Database, value: number): void {
  const clamped = Math.max(0, Math.min(100, Math.round(value)));
  db.prepare("UPDATE game SET seriousness = ? WHERE id = 1").run(clamped);
}

function mapMinistry(row: MinistryRow): Ministry {
  const state = parseJsonColumn<MinistryState>(row.state, `ministries.state[${row.id}]`);
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    playerId: row.player_id,
    isBot: row.is_bot === 1,
    enabled: row.enabled === 1,
    state,
  };
}

const MINISTRY_COLS = "id, name, description, player_id, is_bot, enabled, state";

// Министерства, участвующие в партии (enabled=1): город, лидерборд, обработка
// раунда и сводки видят ТОЛЬКО их. Полный пул (для админ-сетапа) — getAllMinistries.
export function getMinistries(db: Database.Database): Ministry[] {
  const rows = db
    .prepare(
      `SELECT ${MINISTRY_COLS} FROM ministries WHERE enabled = 1 ORDER BY id`,
    )
    .all() as MinistryRow[];
  return rows.map(mapMinistry);
}

// Полный пул министерств (включая выключенные) — нужен ведущему на экране настройки.
export function getAllMinistries(db: Database.Database): Ministry[] {
  const rows = db
    .prepare(`SELECT ${MINISTRY_COLS} FROM ministries ORDER BY id`)
    .all() as MinistryRow[];
  return rows.map(mapMinistry);
}

// Прямой доступ к министерству по id — БЕЗ фильтра по enabled (нужен для
// применения изменений и проверки принадлежности министра).
export function getMinistry(db: Database.Database, id: string): Ministry | null {
  const row = db
    .prepare(`SELECT ${MINISTRY_COLS} FROM ministries WHERE id = ?`)
    .get(id) as MinistryRow | undefined;
  return row ? mapMinistry(row) : null;
}

export function getRoundStatus(
  db: Database.Database,
  roundNumber: number,
): RoundStatus | null {
  const row = db
    .prepare("SELECT status FROM rounds WHERE round_number = ?")
    .get(roundNumber) as RoundRow | undefined;
  return row ? (row.status as RoundStatus) : null;
}
