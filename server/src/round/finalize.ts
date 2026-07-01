import type Database from "better-sqlite3";
import type {
  FinalReport,
  LeaderboardEntry,
  Ministry,
  Problem,
} from "@moc/shared";
import type { AppConfig } from "../config.js";
import type { LlmMessage, LlmProvider } from "../llm/provider.js";
import { loadPrompt } from "../llm/prompt-loader.js";
import { buildRepairMessages, parseFinalReport } from "../llm/schemas.js";
import { getGame, getMinistries } from "../game/game-repo.js";
import { getLeaderboard } from "../game/capital-repo.js";
import { getHistory } from "../game/history-repo.js";
import { insertLlmLog } from "./llm-log.js";
import { RoundProcessingError } from "./process-round.js";

// Внутрипроцессный замок: сервер — один процесс, поэтому простого флага
// достаточно, чтобы два параллельных POST /admin/finalize не сделали два вызова
// LLM и не перезаписали отчёт друг друга (better-sqlite3 синхронный, гонка — на await).
let finalizeInFlight = false;

// Понятная ошибка готовности финала — её текст уходит ведущему. Маппится в 409
// (игра ещё не готова / уже финализирована). Невалидный ответ модели — это
// RoundProcessingError (422), сетевые/прочие — общий Error (502).
export class FinalizeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FinalizeError";
  }
}

// --- Форматтеры для финального промпта ---
function renderProblems(problems: Problem[]): string {
  return problems.length
    ? problems.map((p) => `${p.id}: ${p.text}`).join("; ")
    : "—";
}

function renderMinistries(ministries: Ministry[]): string {
  return ministries
    .map((m) => {
      const s = m.state;
      const kind = m.isBot ? " [бот]" : "";
      return (
        `### ${m.name} (${m.id})${kind}\n` +
        `- Показатели: ${JSON.stringify(s.metrics)}\n` +
        `- Репутация/Влияние/Видимость: ${s.reputation}/${s.influence}/${s.visibility}\n` +
        `- Сильные стороны: ${s.strengths.join("; ") || "—"}\n` +
        `- Проблемы: ${renderProblems(s.problems)}\n` +
        `- Сводка: ${s.summary}`
      );
    })
    .join("\n\n");
}

function renderLeaderboard(entries: LeaderboardEntry[]): string {
  if (entries.length === 0) return "—";
  return entries
    .map(
      (e, i) =>
        `${i + 1}. ${e.name} (${e.ministryId || "—"}) — капитал ${e.capital}`,
    )
    .join("\n");
}

// Дефолтное объяснение коллапса, если модель его не дала (инвариант раздела 17:
// при коллапсе премьера нет и объяснение обязано присутствовать).
function defaultCollapseExplanation(
  leaderboard: LeaderboardEntry[],
): NonNullable<FinalReport["collapseExplanation"]> {
  const worst = leaderboard[leaderboard.length - 1];
  const best = leaderboard[0];
  return {
    whyNoWinner:
      "Страна пришла к коллапсу — ни одно министерство не вытащило её, поэтому пост премьера не присуждается.",
    mainCulprit: worst ? worst.ministryId : "—",
    whoTriedToSave: best ? best.ministryId : "—",
    lesson:
      "Несогласованные решения и накопленные кризисы привели к обрушению — координация важнее отдельных амбиций.",
  };
}

// Финализация игры: собрать финальное состояние, спросить модель, привести отчёт к
// инвариантам (коллапс ⇒ нет премьера + объяснение; иначе премьер обязателен),
// сохранить final_report и перевести игру в 'finalized'. Возвращает отчёт.
export async function finalizeGame(
  db: Database.Database,
  provider: LlmProvider,
  _config: AppConfig,
): Promise<FinalReport> {
  const { gameStatus, currentRound, country, totalRounds, seriousness } =
    getGame(db);
  if (gameStatus === "finalized") {
    throw new FinalizeError("Игра уже финализирована");
  }
  if (gameStatus !== "in_progress") {
    throw new FinalizeError("Игра ещё не готова к финалу");
  }
  // Готовы к финалу только после обработанного последнего раунда.
  const lastRound = db
    .prepare("SELECT status FROM rounds WHERE round_number = ?")
    .get(totalRounds) as { status: string } | undefined;
  if (currentRound !== totalRounds || lastRound?.status !== "processed") {
    throw new FinalizeError("Игра ещё не готова к финалу");
  }
  if (finalizeInFlight) {
    throw new FinalizeError("Финализация уже идёт — дождитесь завершения");
  }
  finalizeInFlight = true;
  try {
    const ministries = getMinistries(db);
  const leaderboard = getLeaderboard(db); // абсолютный капитал, по убыванию
  const history = getHistory(db);
  const compactHistory = history.length
    ? history.map((h) => `Раунд ${h.roundNumber}: ${h.monthSummary}`).join("\n")
    : "Истории нет.";
  const keyEvents = country.events.length
    ? country.events.map((e) => `- ${e}`).join("\n")
    : "—";

  const systemPrompt = loadPrompt("game-master.system.md", {}, db);
  const responseFormat = loadPrompt("final-report.schema.md", {}, db);
  const userPrompt = loadPrompt("final-summary.user.md", {
    round_count: String(totalRounds),
    seriousness: String(seriousness),
    country_name: country.name,
    country_status: country.status,
    country_summary: country.summary,
    country_metrics: JSON.stringify(country.metrics),
    country_problems: renderProblems(country.problems),
    ministries_state: renderMinistries(ministries),
    leaderboard: renderLeaderboard(leaderboard),
    history: compactHistory,
    key_events: keyEvents,
    response_format: responseFormat,
  }, db);
  const messages: LlmMessage[] = [
    { role: "system", content: systemPrompt },
    { role: "user", content: userPrompt },
  ];
  const finalPrompt = `${systemPrompt}\n\n=== USER ===\n${userPrompt}`;
  const logInput = { country, leaderboard, historyCount: history.length };

  // Вне транзакции: запрос в модель + валидация (+ один repair), логирование.
  const raw1 = await provider.complete(messages);
  const parsed1 = parseFinalReport(raw1);
  let report: FinalReport;
  if (parsed1.ok) {
    insertLlmLog(db, {
      type: "final-summary",
      roundNumber: null,
      input: logInput,
      finalPrompt,
      rawResponse: raw1,
      parsedResponse: parsed1.value,
      error: null,
    });
    report = parsed1.value;
  } else {
    insertLlmLog(db, {
      type: "final-summary",
      roundNumber: null,
      input: logInput,
      finalPrompt,
      rawResponse: raw1,
      parsedResponse: null,
      error: parsed1.error,
    });
    const repairMessages = buildRepairMessages(raw1, responseFormat, parsed1.error);
    const raw2 = await provider.complete(repairMessages);
    const parsed2 = parseFinalReport(raw2);
    insertLlmLog(db, {
      type: "repair",
      roundNumber: null,
      input: { kind: "final-summary" },
      finalPrompt: repairMessages.map((m) => m.content).join("\n"),
      rawResponse: raw2,
      parsedResponse: parsed2.ok ? parsed2.value : null,
      error: parsed2.ok ? null : parsed2.error,
    });
    if (!parsed2.ok) {
      throw new RoundProcessingError(
        `Финальный отчёт невалиден даже после repair: ${parsed2.error}`,
      );
    }
    report = parsed2.value;
  }

  // Enforcement коллапса (раздел 17): коллапс по итоговому country_status ИЛИ по
  // вердикту модели ⇒ премьер не назначается, объяснение коллапса обязано быть.
  const isCollapse =
    country.status === "коллапс" || report.countryOutcome === "коллапс";
  if (isCollapse) {
    report = {
      ...report,
      countryOutcome: "коллапс",
      primeMinister: null,
      collapseExplanation:
        report.collapseExplanation ?? defaultCollapseExplanation(leaderboard),
    };
  } else if (report.primeMinister === null) {
    // Не коллапс, но модель не назначила премьера — отчёт некорректен, можно повторить.
    throw new RoundProcessingError(
      "Финальный отчёт без премьер-министра при отсутствии коллапса",
    );
  }

  // В транзакции: сохранить отчёт и перевести игру в 'finalized'.
  const tx = db.transaction(() => {
    db.prepare(
      "INSERT OR REPLACE INTO final_report (id, report) VALUES (1, ?)",
    ).run(JSON.stringify(report));
    db.prepare("UPDATE game SET status = 'finalized' WHERE id = 1").run();
  });
  tx();

    return report;
  } finally {
    finalizeInFlight = false;
  }
}
