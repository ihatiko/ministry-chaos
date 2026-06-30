/**
 * Ручной smoke-тест обработки раунда против ЖИВОГО DeepSeek.
 *
 * НЕ часть `npm test` — реальные сетевые вызовы в тестах запрещены.
 * Этот скрипт намеренно дёргает боевой API DeepSeek и ТРАТИТ ТОКЕНЫ.
 *
 * Запуск (ключ берётся из окружения / .env):
 *   set -a; . ./.env; set +a; npx tsx scripts/smoke-deepseek.mts
 *
 * Что делает:
 *   1. Поднимает in-memory БД с боевым сидом (config/seed.json, 12 министерств).
 *   2. Переводит игру в in_progress, раунд 1.
 *   3. Одно министерство помечает ботом (его ход сгенерирует LLM),
 *      одному подставляет живое решение, остальные получат технический ход.
 *   4. Зовёт processRound с реальным провайдером (createProvider(config)).
 *   5. Печатает результат (сводка месяца, событие, рейтинг) и хвост llm_logs.
 */
import { makeFullSeedDb, startGame } from "../server/src/test/helpers.js";
import { loadConfig } from "../server/src/config.js";
import { createProvider } from "../server/src/llm/factory.js";
import { processRound } from "../server/src/round/process-round.js";
import { upsertDecision } from "../server/src/game/decision-repo.js";
import { getGame } from "../server/src/game/game-repo.js";

async function main(): Promise<void> {
  const config = loadConfig();
  if (config.llmProvider !== "deepseek" || !config.deepseekApiKey) {
    throw new Error(
      "Нужен LLM_PROVIDER=deepseek и непустой DEEPSEEK_API_KEY в окружении " +
        "(подгрузите .env: set -a; . ./.env; set +a).",
    );
  }
  console.log(
    `[smoke] провайдер=${config.llmProvider} модель=${config.deepseekModel} — реальный вызов, тратит токены\n`,
  );

  const db = makeFullSeedDb();
  startGame(db, 1, "collecting");

  // digital — бот (его ход придумает LLM по bot-decision.user.md)
  db.prepare("UPDATE ministries SET is_bot = 1 WHERE id = 'digital'").run();

  // health — живой министр со своим решением
  upsertDecision(db, 1, "health", {
    mainProblem: "Длинные очереди в больницах и нехватка коек.",
    action: "Запускаем единую запись и перераспределяем коечный фонд между регионами.",
    style: "системно",
    successCriteria: "Среднее время ожидания приёма падает на 30% за месяц.",
    risk: "Сопротивление главврачей и сбои при переезде данных.",
    publicExplanation: "Честно объясняем: лечиться станет быстрее, перебои возможны первые недели.",
  });

  // economy, security, … (остальные 10) — без решения → технический ход на сервере.

  console.log("[smoke] вызываю processRound против живого DeepSeek…\n");
  const started = Date.now();
  const result = await processRound(db, createProvider(config), config);
  const ms = Date.now() - started;

  console.log(`[smoke] OK за ${ms} мс. Раунд ${result.roundNumber} обработан.\n`);
  console.log("=== Сводка месяца ===");
  console.log(result.monthSummary, "\n");
  console.log("=== Внешнее событие ===");
  console.log(result.externalEvent ?? "(нет)", "\n");
  console.log("=== Рейтинг (по политкапиталу) ===");
  for (const [i, r] of result.ratingSnapshot.entries()) {
    console.log(`  ${i + 1}. ${r.name} — капитал ${r.capital}`);
  }

  const game = getGame(db);
  console.log(`\n=== Статус страны после раунда: ${game.country.status} ===`);

  // Хвост логов LLM — видно, был ли repair и какие типы запросов прошли.
  const logs = db
    .prepare(
      "SELECT type, round_number, (error IS NOT NULL) AS had_error, length(raw_response) AS raw_len " +
        "FROM llm_logs ORDER BY id",
    )
    .all() as Array<{ type: string; round_number: number; had_error: number; raw_len: number }>;
  console.log("\n=== llm_logs ===");
  for (const l of logs) {
    console.log(
      `  type=${l.type} round=${l.round_number} error=${l.had_error ? "ДА" : "нет"} raw_len=${l.raw_len ?? 0}`,
    );
  }
  const repairs = logs.filter((l) => l.type.includes("repair")).length;
  console.log(`\n[smoke] repair-запросов: ${repairs}`);

  db.close();
}

main().catch((err) => {
  console.error("[smoke] ПРОВАЛ:", err);
  process.exitCode = 1;
});
