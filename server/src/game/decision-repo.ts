import type Database from "better-sqlite3";
import type { Decision, DecisionInput, ExecutionStyle } from "@moc/shared";

interface DecisionRow {
  round_number: number;
  ministry_id: string;
  main_problem: string;
  action: string;
  style: string;
  success_criteria: string;
  risk: string;
  public_explanation: string;
  submitted_at: string;
}

const SELECT_COLS = `round_number, ministry_id, main_problem, action, style,
  success_criteria, risk, public_explanation, submitted_at`;

function mapDecision(row: DecisionRow): Decision {
  return {
    roundNumber: row.round_number,
    // поле Decision.ministerId хранит ministryId (ключ решения)
    ministerId: row.ministry_id,
    mainProblem: row.main_problem,
    action: row.action,
    style: row.style as ExecutionStyle,
    successCriteria: row.success_criteria,
    risk: row.risk,
    publicExplanation: row.public_explanation,
    submittedAt: row.submitted_at,
  };
}

// Решение конкретного министра за раунд (или null, если ещё не подавал)
export function getDecision(
  db: Database.Database,
  roundNumber: number,
  ministerId: string,
): Decision | null {
  const row = db
    .prepare(
      `SELECT ${SELECT_COLS} FROM decisions
       WHERE round_number = ? AND ministry_id = ?`,
    )
    .get(roundNumber, ministerId) as DecisionRow | undefined;
  return row ? mapDecision(row) : null;
}

// Все решения раунда (для будущей обработки раунда)
export function getDecisionsForRound(
  db: Database.Database,
  roundNumber: number,
): Decision[] {
  const rows = db
    .prepare(
      `SELECT ${SELECT_COLS} FROM decisions
       WHERE round_number = ? ORDER BY ministry_id`,
    )
    .all(roundNumber) as DecisionRow[];
  return rows.map(mapDecision);
}

// Идемпотентная подача решения: INSERT, а при повторе — UPDATE с новым submitted_at
export function upsertDecision(
  db: Database.Database,
  roundNumber: number,
  ministerId: string,
  input: DecisionInput,
): Decision {
  const submittedAt = new Date().toISOString();
  db.prepare(
    `INSERT INTO decisions
       (round_number, ministry_id, main_problem, action, style,
        success_criteria, risk, public_explanation, submitted_at)
     VALUES (?,?,?,?,?,?,?,?,?)
     ON CONFLICT(round_number, ministry_id) DO UPDATE SET
       main_problem       = excluded.main_problem,
       action             = excluded.action,
       style              = excluded.style,
       success_criteria   = excluded.success_criteria,
       risk               = excluded.risk,
       public_explanation = excluded.public_explanation,
       submitted_at       = excluded.submitted_at`,
  ).run(
    roundNumber,
    ministerId,
    input.mainProblem,
    input.action,
    input.style,
    input.successCriteria,
    input.risk,
    input.publicExplanation,
    submittedAt,
  );
  return getDecision(db, roundNumber, ministerId)!;
}

/**
 * §6.2: раунд готов к обработке, когда ВСЕ живые министры (is_bot=0) сдали решение.
 * «Живые» считаются только среди enabled-министерств — выключенные в партии не участвуют.
 * Переводит текущий раунд collecting↔ready; не трогает processing/processed.
 * Боты не сдают через UI — их ходы генерируются при обработке, поэтому в расчёт не входят.
 */
export function recomputeRoundReadiness(
  db: Database.Database,
  roundNumber: number,
): void {
  const cur = db
    .prepare("SELECT status FROM rounds WHERE round_number = ?")
    .get(roundNumber) as { status: string } | undefined;
  if (!cur || cur.status === "processed" || cur.status === "processing") return;

  const live = db
    .prepare("SELECT id FROM ministries WHERE is_bot = 0 AND enabled = 1")
    .all() as { id: string }[];
  const submitted = new Set(
    (
      db
        .prepare("SELECT ministry_id FROM decisions WHERE round_number = ?")
        .all(roundNumber) as { ministry_id: string }[]
    ).map((r) => r.ministry_id),
  );
  const allIn = live.length > 0 && live.every((m) => submitted.has(m.id));
  db.prepare("UPDATE rounds SET status = ? WHERE round_number = ?").run(
    allIn ? "ready" : "collecting",
    roundNumber,
  );
}
