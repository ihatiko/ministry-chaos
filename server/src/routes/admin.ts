import { Router } from "express";
import type Database from "better-sqlite3";
import type {
  AdminRoundView,
  AdminSetupInput,
  AdminSetupView,
  LlmLogView,
} from "@moc/shared";
import type { AppConfig } from "../config.js";
import type { LlmProvider } from "../llm/provider.js";
import { requireAuth, requireAdmin } from "../auth/middleware.js";
import {
  getGame,
  getMinistries,
  getMinistry,
  getRoundStatus,
} from "../game/game-repo.js";
import { getDecisionsForRound } from "../game/decision-repo.js";
import { getUserById } from "../auth/users-repo.js";
import { processRound, RoundProcessingError } from "../round/process-round.js";
import { finalizeGame, FinalizeError } from "../round/finalize.js";
import { resetGame } from "../seed.js";
import { loadSeed } from "../seed-loader.js";

// --- Сборка экрана настройки из БД ---
function buildSetupView(db: Database.Database): AdminSetupView {
  const game = getGame(db);
  const ministries = getMinistries(db).map((m) => {
    const player = m.playerId ? getUserById(db, m.playerId) : null;
    return {
      id: m.id,
      name: m.name,
      isBot: m.isBot,
      playerName: player?.name ?? "",
      pin: player?.pin ?? "",
    };
  });
  return {
    countryName: game.country.name,
    countrySummary: game.country.summary,
    ministries,
  };
}

// --- Валидация настройки игры ---
function validateSetup(db: Database.Database, body: unknown): {
  errors: string[];
  input?: AdminSetupInput;
} {
  const b = (body ?? {}) as Record<string, unknown>;
  const errors: string[] = [];

  const countryName =
    typeof b.countryName === "string" ? b.countryName.trim() : "";
  if (!countryName) {
    errors.push("Название страны: поле обязательно");
  }
  const countrySummary =
    typeof b.countrySummary === "string" ? b.countrySummary : "";

  const rawMinistries = Array.isArray(b.ministries) ? b.ministries : [];
  if (rawMinistries.length === 0) {
    errors.push("Список министерств пуст");
    return { errors };
  }

  // PIN-ы должны быть уникальны среди ВСЕХ пользователей, включая админа.
  // Стартуем множество с PIN-ов пользователей, которых эта форма не трогает
  // (роль admin — у него нет привязки к редактируемым министерствам).
  const usedPins = new Set<string>();
  const adminPins = db
    .prepare("SELECT pin FROM users WHERE role = 'admin'")
    .all() as Array<{ pin: string }>;
  for (const { pin } of adminPins) usedPins.add(pin);

  const ministries: AdminSetupInput["ministries"] = [];
  let liveCount = 0;
  for (const raw of rawMinistries) {
    const m = (raw ?? {}) as Record<string, unknown>;
    const id = typeof m.id === "string" ? m.id : "";
    const name = typeof m.name === "string" ? m.name.trim() : "";
    const isBot = m.isBot === true;
    const playerName =
      typeof m.playerName === "string" ? m.playerName.trim() : "";
    const pin = typeof m.pin === "string" ? m.pin.trim() : "";
    const label = name || id || "министерство";

    if (!name) errors.push(`${label}: название обязательно`);
    if (!pin) {
      errors.push(`${label}: PIN обязателен`);
    } else if (pin.length < 4) {
      errors.push(`${label}: PIN должен быть не короче 4 символов`);
    } else if (usedPins.has(pin)) {
      errors.push(`${label}: PIN «${pin}» не уникален`);
    } else {
      usedPins.add(pin);
    }

    if (!isBot) liveCount += 1;
    ministries.push({ id, isBot, name, playerName, pin });
  }

  if (liveCount < 1) {
    errors.push("Нужен хотя бы один живой министр");
  }

  if (errors.length > 0) return { errors };
  return { errors, input: { countryName, countrySummary, ministries } };
}

export function createAdminRouter(
  db: Database.Database,
  config: AppConfig,
  getProvider: () => LlmProvider,
): Router {
  const router = Router();
  // Все эндпоинты ведущего закрыты авторизацией и ролью admin.
  router.use(requireAuth(config.jwtSecret), requireAdmin());

  // Текущая конфигурация игры (страна + 12 министерств с именами/PIN)
  router.get("/setup", (_req, res) => {
    res.json(buildSetupView(db));
  });

  // Сохранить настройку — только в фазе setup
  router.put("/setup", (req, res) => {
    const { gameStatus } = getGame(db);
    if (gameStatus !== "setup") {
      res
        .status(409)
        .json({ error: "Настройку можно менять только до старта игры" });
      return;
    }

    const { errors, input } = validateSetup(db, req.body);
    if (errors.length > 0 || !input) {
      res.status(400).json({ error: "Проверьте настройку", fields: errors });
      return;
    }

    const tx = db.transaction(() => {
      db.prepare(
        "UPDATE game SET country_name = ?, summary = ? WHERE id = 1",
      ).run(input.countryName, input.countrySummary);

      const updMinistry = db.prepare(
        "UPDATE ministries SET name = ?, is_bot = ? WHERE id = ?",
      );
      const updUser = db.prepare("UPDATE users SET name = ?, pin = ? WHERE id = ?");
      for (const m of input.ministries) {
        // player_id НЕ трогаем: у бота сохраняется его seed-владелец
        updMinistry.run(m.name, m.isBot ? 1 : 0, m.id);
        const ministry = getMinistry(db, m.id);
        if (ministry?.playerId) {
          updUser.run(m.playerName, m.pin, ministry.playerId);
        }
      }
    });
    tx();

    res.json(buildSetupView(db));
  });

  // Начать игру: setup → in_progress, создать раунд 1
  router.post("/start", (_req, res) => {
    const { gameStatus } = getGame(db);
    if (gameStatus !== "setup") {
      res.status(409).json({ error: "Игра уже начата" });
      return;
    }
    const tx = db.transaction(() => {
      db.prepare(
        "UPDATE game SET status = 'in_progress', current_round = 1 WHERE id = 1",
      ).run();
      db.prepare(
        "INSERT OR IGNORE INTO rounds (round_number, status) VALUES (1, 'collecting')",
      ).run();
    });
    tx();
    res.json({ ok: true, gameStatus: "in_progress", round: 1 });
  });

  // Обработать текущий раунд через LLM-провайдер
  router.post("/process-round", async (_req, res) => {
    const { gameStatus } = getGame(db);
    if (gameStatus !== "in_progress") {
      res.status(409).json({ error: "Игра не идёт — обработка недоступна" });
      return;
    }
    try {
      const result = await processRound(db, getProvider(), config);
      res.json({
        ok: true,
        round: result.roundNumber,
        monthSummary: result.monthSummary,
      });
    } catch (e) {
      if (e instanceof RoundProcessingError) {
        // Состояние цело, раунд возвращён движком в 'ready' — можно повторить.
        res.status(422).json({ error: e.message, retriable: true });
        return;
      }
      // Прочее (сеть / ключ DeepSeek / парс ответа модели): движок уже откатил
      // транзакцию и вернул раунд в 'ready'. Не роняем сервер 500-кой — отдаём
      // понятное сообщение с пометкой retriable, чтобы ведущий мог повторить.
      const msg = e instanceof Error ? e.message : String(e);
      res.status(502).json({
        error: `Ошибка вызова языковой модели: ${msg}`,
        retriable: true,
      });
    }
  });

  // Финализировать игру после обработанного 12-го раунда
  router.post("/finalize", async (_req, res) => {
    try {
      const report = await finalizeGame(db, getProvider(), config);
      res.json({ report });
    } catch (e) {
      if (e instanceof FinalizeError) {
        // Игра не готова к финалу или уже финализирована — конфликт состояния.
        res.status(409).json({ error: e.message });
        return;
      }
      if (e instanceof RoundProcessingError) {
        // Невалидный ответ модели даже после repair — состояние не тронуто, можно повторить.
        res.status(422).json({ error: e.message, retriable: true });
        return;
      }
      // Прочее (сеть / ключ DeepSeek): отдаём понятное сообщение с пометкой retriable.
      const msg = e instanceof Error ? e.message : String(e);
      res.status(502).json({
        error: `Ошибка вызова языковой модели: ${msg}`,
        retriable: true,
      });
    }
  });

  // Сбросить игру к сиду (логи llm_logs сохраняются); возвращает в setup
  router.post("/reset", (_req, res) => {
    resetGame(db, loadSeed());
    res.json({ ok: true, gameStatus: "setup" });
  });

  // Сводка текущего раунда: кто из 12 министерств сдал решение
  router.get("/round", (_req, res) => {
    const { gameStatus, currentRound } = getGame(db);
    const roundStatus =
      gameStatus === "setup" ? "setup" : getRoundStatus(db, currentRound);
    const decisions = getDecisionsForRound(db, currentRound);
    // ключ решения = ministryId (хранится в Decision.ministerId)
    const byMinistry = new Map(decisions.map((d) => [d.ministerId, d]));

    const submissions = getMinistries(db).map((m) => {
      const decision = byMinistry.get(m.id) ?? null;
      return {
        ministryId: m.id,
        ministryName: m.name,
        isBot: m.isBot,
        submitted: decision !== null,
        decision,
      };
    });

    const view: AdminRoundView = {
      roundNumber: currentRound,
      roundStatus: roundStatus ?? "setup",
      gameStatus,
      submissions,
    };
    res.json(view);
  });

  // Последние записи логов LLM (по времени убыванию)
  router.get("/logs", (req, res) => {
    const raw = Number(req.query.limit);
    const limit = Number.isFinite(raw) && raw > 0 ? Math.min(raw, 200) : 50;
    const rows = db
      .prepare(
        `SELECT id, created_at, type, round_number, input, final_prompt,
                raw_response, parsed_response, error
         FROM llm_logs ORDER BY created_at DESC, id DESC LIMIT ?`,
      )
      .all(limit) as Array<{
      id: number;
      created_at: string;
      type: string;
      round_number: number | null;
      input: string | null;
      final_prompt: string | null;
      raw_response: string | null;
      parsed_response: string | null;
      error: string | null;
    }>;
    const logs: LlmLogView[] = rows.map((r) => ({
      id: r.id,
      createdAt: r.created_at,
      type: r.type,
      roundNumber: r.round_number,
      input: r.input,
      finalPrompt: r.final_prompt,
      rawResponse: r.raw_response,
      parsedResponse: r.parsed_response,
      error: r.error,
    }));
    res.json({ logs });
  });

  return router;
}
