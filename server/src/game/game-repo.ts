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

export interface GameInfo {
  country: CountryState;
  gameStatus: GameStatus;
  currentRound: number;
}

// Состояние страны + статус игры из единственной строки game (JSON-поля распарсены)
export function getGame(db: Database.Database): GameInfo {
  const row = db
    .prepare(
      `SELECT country_name, status, country_status, current_round, summary,
              country_metrics, country_problems, country_events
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
    metrics: JSON.parse(row.country_metrics),
    problems: JSON.parse(row.country_problems),
    events: JSON.parse(row.country_events),
  };
  return {
    country,
    gameStatus: row.status as GameStatus,
    currentRound: row.current_round,
  };
}

function mapMinistry(row: MinistryRow): Ministry {
  const state = JSON.parse(row.state) as MinistryState;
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
