import type Database from "better-sqlite3";
import {
  EXECUTION_STYLES,
  type CountryMetrics,
  type CountryState,
  type DecisionInput,
  type LeaderboardEntry,
  type Ministry,
  type Problem,
  type RoundResult,
} from "@moc/shared";
import type { AppConfig } from "../config.js";
import type { LlmMessage, LlmProvider } from "../llm/provider.js";
import { loadPrompt } from "../llm/prompt-loader.js";
import {
  BOT_DECISION_SCHEMA_DOC,
  buildRepairMessages,
  parseBotDecision,
  parseRoundResult,
} from "../llm/schemas.js";
import {
  getGame,
  getMinistries,
  getMinistry,
  getRoundStatus,
} from "../game/game-repo.js";
import {
  getDecisionsForRound,
  upsertDecision,
} from "../game/decision-repo.js";
import { openRoundDeadline } from "../game/timer-repo.js";
import { getHistory, type StoredRoundResult } from "../game/history-repo.js";
import { getLeaderboard } from "../game/capital-repo.js";
import { insertLlmLog } from "./llm-log.js";
import { computeCountryStatus } from "./country-status.js";

// Технический ход за министра, не подавшего решение к моменту обработки.
export const TECHNICAL_MOVE =
  "Министерство не предприняло активных действий в этом месяце.";

// Понятная ошибка обработки раунда — её текст уходит ведущему (этап 5B).
export class RoundProcessingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RoundProcessingError";
  }
}

const clamp = (n: number): number => Math.max(0, Math.min(100, Math.round(n)));

// --- Источник хода каждого министерства ---
interface MinistryTurn {
  ministryId: string;
  ministryName: string;
  source: "live" | "bot" | "technical";
  decision: DecisionInput | null; // null только для технического хода
}

function toInput(d: {
  mainProblem: string;
  action: string;
  style: DecisionInput["style"];
  successCriteria: string;
  risk: string;
  publicExplanation: string;
}): DecisionInput {
  return {
    mainProblem: d.mainProblem,
    action: d.action,
    style: d.style,
    successCriteria: d.successCriteria,
    risk: d.risk,
    publicExplanation: d.publicExplanation,
  };
}

// --- Форматтеры для промпта ---
function renderProblems(problems: Problem[]): string {
  return problems.length
    ? problems.map((p) => `${p.id}: ${p.text}`).join("; ")
    : "—";
}

function renderMinistries(ministries: Ministry[]): string {
  return ministries
    .map((m) => {
      const s = m.state;
      return (
        `### ${m.name} (${m.id})\n` +
        `- Описание: ${m.description}\n` +
        `- Показатели: ${JSON.stringify(s.metrics)}\n` +
        `- Репутация/Влияние/Видимость: ${s.reputation}/${s.influence}/${s.visibility}\n` +
        `- Сильные стороны: ${s.strengths.join("; ") || "—"}\n` +
        `- Проблемы: ${renderProblems(s.problems)}\n` +
        `- Сводка: ${s.summary}`
      );
    })
    .join("\n\n");
}

function renderDecisions(turns: MinistryTurn[]): string {
  return turns
    .map((t) => {
      const head = `### ${t.ministryName} (${t.ministryId})`;
      if (t.source === "technical" || !t.decision) {
        return `${head}\n${TECHNICAL_MOVE}`;
      }
      const d = t.decision;
      const tag = t.source === "bot" ? " [бот]" : "";
      return (
        `${head}${tag}\n` +
        `- Главная проблема: ${d.mainProblem}\n` +
        `- Что делаем: ${d.action}\n` +
        `- Стиль: ${d.style}\n` +
        `- Что считаем успехом: ${d.successCriteria}\n` +
        `- Какой риск принимаем: ${d.risk}\n` +
        `- Как объясняем обществу: ${d.publicExplanation}`
      );
    })
    .join("\n\n");
}

// --- Бот-ход: сгенерировать решение бот-министерства через LLM (+ repair) ---
async function generateBotDecision(
  db: Database.Database,
  provider: LlmProvider,
  country: CountryState,
  ministry: Ministry,
  roundNumber: number,
): Promise<DecisionInput> {
  const systemPrompt = loadPrompt("game-master.system.md", {}, db);
  const userPrompt = loadPrompt("bot-decision.user.md", {
    round_number: String(roundNumber),
    country_name: country.name,
    country_status: country.status,
    country_summary: country.summary,
    country_metrics: JSON.stringify(country.metrics),
    country_problems: renderProblems(country.problems),
    ministry_id: ministry.id,
    ministry_name: ministry.name,
    ministry_description: ministry.description,
    ministry_metrics: JSON.stringify(ministry.state.metrics),
    ministry_strengths: ministry.state.strengths.join("; ") || "—",
    ministry_problems: renderProblems(ministry.state.problems),
    ministry_summary: ministry.state.summary,
    styles: EXECUTION_STYLES.join(", "),
  }, db);
  const messages: LlmMessage[] = [
    { role: "system", content: systemPrompt },
    { role: "user", content: userPrompt },
  ];
  const finalPrompt = `${systemPrompt}\n\n=== USER ===\n${userPrompt}`;
  const logInput = { ministryId: ministry.id, roundNumber };

  const raw = await provider.complete(messages);
  const parsed = parseBotDecision(raw);
  if (parsed.ok) {
    insertLlmLog(db, {
      type: "bot-decision",
      roundNumber,
      input: logInput,
      finalPrompt,
      rawResponse: raw,
      parsedResponse: parsed.value,
      error: null,
    });
    return parsed.value;
  }

  insertLlmLog(db, {
    type: "bot-decision",
    roundNumber,
    input: logInput,
    finalPrompt,
    rawResponse: raw,
    parsedResponse: null,
    error: parsed.error,
  });

  const repairMessages = buildRepairMessages(raw, BOT_DECISION_SCHEMA_DOC, parsed.error);
  const raw2 = await provider.complete(repairMessages);
  const parsed2 = parseBotDecision(raw2);
  insertLlmLog(db, {
    type: "repair",
    roundNumber,
    input: { ...logInput, kind: "bot-decision" },
    finalPrompt: repairMessages.map((m) => m.content).join("\n"),
    rawResponse: raw2,
    parsedResponse: parsed2.ok ? parsed2.value : null,
    error: parsed2.ok ? null : parsed2.error,
  });
  if (!parsed2.ok) {
    throw new RoundProcessingError(
      `Бот-решение «${ministry.id}» невалидно даже после repair: ${parsed2.error}`,
    );
  }
  return parsed2.value;
}

// --- Применение результата раунда (в одной транзакции, клампинг 0..100) ---
// Возвращает абсолютный снимок рейтинга, записанный для этого раунда.
function applyRoundResult(
  db: Database.Database,
  roundNumber: number,
  result: RoundResult,
): LeaderboardEntry[] {
  const tx = db.transaction((): LeaderboardEntry[] => {
    const game = getGame(db);
    const country = game.country;

    // Показатели страны: дельты + кламп 0..100
    const metrics: Record<string, number> = { ...country.metrics };
    for (const [k, delta] of Object.entries(result.countryChanges)) {
      if (k in metrics) metrics[k] = clamp(metrics[k] + delta);
    }
    // Проблемы страны: снять решённые, добавить новые
    const resolved = new Set(result.resolvedCountryProblems);
    const problems = [
      ...country.problems.filter((p) => !resolved.has(p.id)),
      ...result.newCountryProblems,
    ];
    // Внешнее событие месяца
    const events = [...country.events];
    if (result.externalEvent && result.externalEvent.trim()) {
      events.push(result.externalEvent);
    }
    const summary = result.monthSummary || country.summary;
    // Нарративный статус страны (5.2) — детерминированно по новым (склампленным)
    // метрикам и числу активных проблем. game.status (лайфцикл) не трогаем.
    const countryStatus = computeCountryStatus(
      metrics as CountryMetrics,
      problems.length,
    );
    db.prepare(
      `UPDATE game SET summary = ?, country_status = ?, country_metrics = ?, country_problems = ?, country_events = ? WHERE id = 1`,
    ).run(
      summary,
      countryStatus,
      JSON.stringify(metrics),
      JSON.stringify(problems),
      JSON.stringify(events),
    );

    // Министерства: метрики/репутация/влияние/видимость (дельты + кламп), сводка, проблемы
    for (const [ministryId, ch] of Object.entries(result.ministryChanges)) {
      const m = getMinistry(db, ministryId);
      if (!m) continue;
      const st = m.state;
      if (ch.metrics) {
        for (const [k, d] of Object.entries(ch.metrics)) {
          if (k in st.metrics) st.metrics[k] = clamp(st.metrics[k] + d);
        }
      }
      if (ch.reputation != null) st.reputation = clamp(st.reputation + ch.reputation);
      if (ch.influence != null) st.influence = clamp(st.influence + ch.influence);
      if (ch.visibility != null) st.visibility = clamp(st.visibility + ch.visibility);
      if (ch.summary) st.summary = ch.summary;
      if (ch.resolvedProblemIds?.length) {
        const drop = new Set(ch.resolvedProblemIds);
        st.problems = st.problems.filter((p) => !drop.has(p.id));
      }
      if (ch.newProblems?.length) st.problems = [...st.problems, ...ch.newProblems];
      db.prepare("UPDATE ministries SET state = ? WHERE id = ?").run(
        JSON.stringify(st),
        ministryId,
      );
    }

    // Политкапитал: дельта по ministryId → пишем в political_capital по ministry.player_id.
    // Нижняя граница — 0: капитал не уходит в минус (клампим MAX(0, …) при записи,
    // поэтому после обнуления он копится заново от 0, а не гасит «долг»).
    for (const [ministryId, delta] of Object.entries(result.politicalCapitalChanges)) {
      const m = getMinistry(db, ministryId);
      if (!m || !m.playerId) continue;
      db.prepare(
        "UPDATE political_capital SET value = MAX(0, value + ?) WHERE minister_id = ?",
      ).run(Math.round(delta), m.playerId);
    }

    // Абсолютный снимок рейтинга ПОСЛЕ начисления капитала (LeaderboardEntry[]).
    // Это источник истины истории: министр видит абсолютный капитал на момент раунда,
    // а не дельту. Считаем здесь, в той же транзакции, после всех начислений выше.
    const ratingSnapshot = getLeaderboard(db);

    // round_results (включая hiddenConsequences и абсолютный снимок рейтинга)
    db.prepare(
      `INSERT OR REPLACE INTO round_results
         (round_number, month_summary, external_event, country_changes, ministry_changes,
          new_country_problems, resolved_country_problems, political_capital_changes,
          rating, hidden_consequences, rating_snapshot)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    ).run(
      roundNumber,
      result.monthSummary,
      result.externalEvent,
      JSON.stringify(result.countryChanges),
      JSON.stringify(result.ministryChanges),
      JSON.stringify(result.newCountryProblems),
      JSON.stringify(result.resolvedCountryProblems),
      JSON.stringify(result.politicalCapitalChanges),
      JSON.stringify(result.rating),
      JSON.stringify(result.hiddenConsequences),
      JSON.stringify(ratingSnapshot),
    );

    // Раунд обработан; если не последний — создаём следующий и сдвигаем current_round
    db.prepare("UPDATE rounds SET status = 'processed' WHERE round_number = ?").run(
      roundNumber,
    );
    if (roundNumber < getGame(db).totalRounds) {
      db.prepare(
        "INSERT OR IGNORE INTO rounds (round_number, status) VALUES (?, 'collecting')",
      ).run(roundNumber + 1);
      db.prepare("UPDATE game SET current_round = ? WHERE id = 1").run(roundNumber + 1);
      // Перезапускаем таймер хода на следующий раунд.
      openRoundDeadline(db, roundNumber + 1);
    }
    return ratingSnapshot;
  });
  return tx();
}

// Ядро обработки раунда. Вне транзакции: сбор состояния, бот-ходы, вызов LLM,
// валидация (+ один repair), логирование. В одной транзакции: применение.
// При любой ошибке состояние игры не портится, статус раунда возвращается в 'ready'.
export async function processRound(
  db: Database.Database,
  provider: LlmProvider,
  _config: AppConfig,
): Promise<StoredRoundResult> {
  const { gameStatus, currentRound } = getGame(db);
  if (gameStatus !== "in_progress") {
    throw new RoundProcessingError("Игра не идёт — обработка раунда недоступна");
  }
  const status = getRoundStatus(db, currentRound);
  if (status === null) {
    throw new RoundProcessingError(`Раунд ${currentRound} не найден`);
  }
  if (status === "processing") {
    throw new RoundProcessingError("Раунд уже обрабатывается");
  }
  if (status === "processed") {
    throw new RoundProcessingError("Раунд уже обработан");
  }

  // Атомарный замок: перевести в 'processing' только из collecting/ready.
  // Если кто-то опередил — changes === 0, выходим без сброса (владелец — другой запуск).
  const locked = db
    .prepare(
      "UPDATE rounds SET status = 'processing' WHERE round_number = ? AND status IN ('collecting','ready')",
    )
    .run(currentRound);
  if (locked.changes === 0) {
    throw new RoundProcessingError("Раунд недоступен для обработки");
  }

  try {
    const game = getGame(db);
    const country = game.country;
    const ministries = getMinistries(db);
    const decisions = getDecisionsForRound(db, currentRound);
    // ключ решения = ministryId (поле Decision.ministerId хранит ministryId)
    const byMinistry = new Map(decisions.map((d) => [d.ministerId, d]));

    const turns: MinistryTurn[] = [];
    for (const m of ministries) {
      const existing = byMinistry.get(m.id);
      if (existing) {
        turns.push({
          ministryId: m.id,
          ministryName: m.name,
          source: "live",
          decision: toInput(existing),
        });
      } else if (m.isBot) {
        const botInput = await generateBotDecision(db, provider, country, m, currentRound);
        // Персистим бот-решение, чтобы у раунда был полный набор ходов (для ведущего/истории)
        upsertDecision(db, currentRound, m.id, botInput);
        turns.push({
          ministryId: m.id,
          ministryName: m.name,
          source: "bot",
          decision: botInput,
        });
      } else {
        turns.push({
          ministryId: m.id,
          ministryName: m.name,
          source: "technical",
          decision: null,
        });
      }
    }

    const history = getHistory(db);
    const compactHistory = history.length
      ? history.map((h) => `Раунд ${h.roundNumber}: ${h.monthSummary}`).join("\n")
      : "Истории пока нет (первый месяц).";
    const pending = history.flatMap((h) => h.hiddenConsequences);
    const pendingText = pending.length ? pending.map((c) => `- ${c}`).join("\n") : "Нет.";

    const systemPrompt = loadPrompt("game-master.system.md", {}, db);
    const responseFormat = loadPrompt("round-result.schema.md", {}, db);
    const userPrompt = loadPrompt("process-round.user.md", {
      round_number: String(currentRound),
      seriousness: String(game.seriousness),
      country_name: country.name,
      country_status: country.status,
      country_summary: country.summary,
      country_metrics: JSON.stringify(country.metrics),
      country_problems: renderProblems(country.problems),
      ministries_state: renderMinistries(ministries),
      decisions: renderDecisions(turns),
      history: compactHistory,
      pending_consequences: pendingText,
      response_format: responseFormat,
    }, db);
    const messages: LlmMessage[] = [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ];
    const finalPrompt = `${systemPrompt}\n\n=== USER ===\n${userPrompt}`;
    const logInput = {
      round: currentRound,
      country,
      turns,
      historyCount: history.length,
    };

    const raw1 = await provider.complete(messages);
    const parsed1 = parseRoundResult(raw1);
    let result: RoundResult;
    if (parsed1.ok) {
      insertLlmLog(db, {
        type: "process-round",
        roundNumber: currentRound,
        input: logInput,
        finalPrompt,
        rawResponse: raw1,
        parsedResponse: parsed1.value,
        error: null,
      });
      result = parsed1.value;
    } else {
      insertLlmLog(db, {
        type: "process-round",
        roundNumber: currentRound,
        input: logInput,
        finalPrompt,
        rawResponse: raw1,
        parsedResponse: null,
        error: parsed1.error,
      });
      const repairMessages = buildRepairMessages(raw1, responseFormat, parsed1.error);
      const raw2 = await provider.complete(repairMessages);
      const parsed2 = parseRoundResult(raw2);
      insertLlmLog(db, {
        type: "repair",
        roundNumber: currentRound,
        input: { round: currentRound, kind: "process-round" },
        finalPrompt: repairMessages.map((m) => m.content).join("\n"),
        rawResponse: raw2,
        parsedResponse: parsed2.ok ? parsed2.value : null,
        error: parsed2.ok ? null : parsed2.error,
      });
      if (!parsed2.ok) {
        throw new RoundProcessingError(
          `Модель вернула невалидный ответ даже после repair: ${parsed2.error}`,
        );
      }
      result = parsed2.value;
    }

    const ratingSnapshot = applyRoundResult(db, currentRound, result);
    return { roundNumber: currentRound, ...result, ratingSnapshot };
  } catch (e) {
    // Применение шло в транзакции и откатилось само; возвращаем раунд в ИСХОДНЫЙ
    // статус до замка (collecting/ready), а не всегда 'ready' — иначе неполностью
    // собранный раунд ложно помечался бы готовым.
    db.prepare("UPDATE rounds SET status = ? WHERE round_number = ?").run(
      status,
      currentRound,
    );
    throw e;
  }
}
