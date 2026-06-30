import type Database from "better-sqlite3";

export type LlmLogType = "process-round" | "bot-decision" | "repair" | "final-summary";

export interface LlmLogEntry {
  type: LlmLogType;
  roundNumber: number | null;
  input: unknown; // будет сериализован в JSON
  finalPrompt: string;
  rawResponse: string;
  parsedResponse: unknown | null; // null, если распарсить не удалось
  error: string | null;
}

// Запись одного обращения к модели (включая repair и бот-ходы) в llm_logs.
// Логи сохраняются даже при сбросе игры (раздел 14).
export function insertLlmLog(db: Database.Database, entry: LlmLogEntry): void {
  db.prepare(
    `INSERT INTO llm_logs
       (created_at, type, round_number, input, final_prompt, raw_response, parsed_response, error)
     VALUES (?,?,?,?,?,?,?,?)`,
  ).run(
    new Date().toISOString(),
    entry.type,
    entry.roundNumber,
    JSON.stringify(entry.input),
    entry.finalPrompt,
    entry.rawResponse,
    entry.parsedResponse === null ? null : JSON.stringify(entry.parsedResponse),
    entry.error,
  );
}
