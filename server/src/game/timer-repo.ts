import type Database from "better-sqlite3";

// Механика таймера хода: время на сбор решений и дедлайн текущего раунда.
// По истечении дедлайна раунд обрабатывается автоматически (триггер — пульт
// ведущего), не сдавшие живые министры получают технический ход.

const MIN_TURN_SECONDS = 60; // 1 минута
const MAX_TURN_SECONDS = 24 * 60 * 60; // сутки — верхняя защита от абсурда
const DEFAULT_TURN_SECONDS = 15 * 60;

/** Время на ход (сек). При отсутствии/битом значении — дефолт 900. */
export function getTurnSeconds(db: Database.Database): number {
  const row = db.prepare("SELECT turn_seconds FROM game WHERE id = 1").get() as
    | { turn_seconds: number }
    | undefined;
  const v = row?.turn_seconds;
  return typeof v === "number" && v > 0 ? v : DEFAULT_TURN_SECONDS;
}

/** Клэмпит минуты в допустимый диапазон и возвращает секунды. */
export function turnMinutesToSeconds(minutes: number): number {
  const secs = Math.round(minutes * 60);
  return Math.max(MIN_TURN_SECONDS, Math.min(MAX_TURN_SECONDS, secs));
}

export function setTurnSeconds(db: Database.Database, seconds: number): void {
  const clamped = Math.max(MIN_TURN_SECONDS, Math.min(MAX_TURN_SECONDS, seconds));
  db.prepare("UPDATE game SET turn_seconds = ? WHERE id = 1").run(clamped);
}

/** ISO-дедлайн раунда или null. */
export function getRoundDeadline(
  db: Database.Database,
  roundNumber: number,
): string | null {
  const row = db
    .prepare("SELECT deadline_at FROM rounds WHERE round_number = ?")
    .get(roundNumber) as { deadline_at: string | null } | undefined;
  return row?.deadline_at ?? null;
}

/**
 * Ставит дедлайн раунда = now + turn_seconds и возвращает его (ISO).
 * Вызывается при открытии раунда (старт игры, создание следующего раунда).
 */
export function openRoundDeadline(
  db: Database.Database,
  roundNumber: number,
  nowMs: number = Date.now(),
): string {
  const deadline = new Date(nowMs + getTurnSeconds(db) * 1000).toISOString();
  db.prepare("UPDATE rounds SET deadline_at = ? WHERE round_number = ?").run(
    deadline,
    roundNumber,
  );
  return deadline;
}
