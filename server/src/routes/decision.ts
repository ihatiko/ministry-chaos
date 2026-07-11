import { Router } from "express";
import type Database from "better-sqlite3";
import { EXECUTION_STYLES } from "@moc/shared";
import type { DecisionInput, ExecutionStyle } from "@moc/shared";
import type { AppConfig } from "../config.js";
import { requireAuth } from "../auth/middleware.js";
import type { LastRoundDecisionsDTO } from "@moc/shared";
import { getGame, getMinistries, getRoundStatus } from "../game/game-repo.js";
import { getRoundDeadline } from "../game/timer-repo.js";
import {
  getDecision,
  getDecisionsForRound,
  recomputeRoundReadiness,
  upsertDecision,
} from "../game/decision-repo.js";

// Дедлайн раунда истёк? (null-дедлайн трактуется как «нет ограничения».)
function deadlinePassed(
  db: Database.Database,
  roundNumber: number,
  nowMs: number = Date.now(),
): boolean {
  const deadline = getRoundDeadline(db, roundNumber);
  if (!deadline) return false;
  const ts = new Date(deadline).getTime();
  return Number.isFinite(ts) && nowMs > ts;
}

// Пять текстовых полей решения (стиль валидируется отдельно — это чип-выбор).
const TEXT_FIELDS: Array<{ key: keyof DecisionInput; label: string }> = [
  { key: "mainProblem", label: "Главная проблема месяца" },
  { key: "action", label: "Что делаем" },
  { key: "successCriteria", label: "Что считаем успехом" },
  { key: "risk", label: "Какой риск принимаем" },
  { key: "publicExplanation", label: "Как объясняем обществу" },
];

interface Validated {
  errors: string[];
  input?: DecisionInput;
}

function validate(body: unknown, minLength: number): Validated {
  const b = (body ?? {}) as Record<string, unknown>;
  const errors: string[] = [];
  const text: Record<string, string> = {};

  for (const { key, label } of TEXT_FIELDS) {
    const value = b[key];
    if (typeof value !== "string" || value.trim().length === 0) {
      errors.push(`${label}: поле обязательно`);
      continue;
    }
    const trimmed = value.trim();
    if (trimmed.length < minLength) {
      errors.push(`${label}: минимум ${minLength} символов`);
      continue;
    }
    text[key] = trimmed;
  }

  const style = b.style;
  if (typeof style !== "string" || style.trim().length === 0) {
    errors.push("Стиль исполнения: поле обязательно");
  } else if (!(EXECUTION_STYLES as readonly string[]).includes(style)) {
    errors.push("Стиль исполнения: недопустимое значение");
  }

  if (errors.length > 0) {
    return { errors };
  }

  return {
    errors,
    input: {
      mainProblem: text.mainProblem,
      action: text.action,
      successCriteria: text.successCriteria,
      risk: text.risk,
      publicExplanation: text.publicExplanation,
      style: style as ExecutionStyle,
    },
  };
}

export function createDecisionRouter(
  db: Database.Database,
  config: AppConfig,
): Router {
  const router = Router();
  const auth = requireAuth(config.jwtSecret);

  // Текущее решение министра + можно ли его менять
  router.get("/decision", auth, (req, res) => {
    const user = req.user!;
    const { gameStatus, currentRound } = getGame(db);
    const roundStatus =
      gameStatus === "setup" ? "setup" : getRoundStatus(db, currentRound);
    // Редактировать можно только во время сбора ходов — не во время обработки
    // (LLM уже снял снимок решений), не после и не по истечении дедлайна хода.
    const editable =
      gameStatus === "in_progress" &&
      (roundStatus === "collecting" || roundStatus === "ready") &&
      !deadlinePassed(db, currentRound);

    const ministryId = user.role === "minister" ? user.ministryId : null;
    const decision = ministryId
      ? getDecision(db, currentRound, ministryId)
      : null;

    res.json({ decision, editable });
  });

  // Решения всех министерств за ПОСЛЕДНИЙ обработанный раунд (прозрачность между
  // командами). Раскрываем только обработанные раунды — не текущий сбор ходов,
  // чтобы нельзя было подсмотреть чужие ходы до обработки.
  router.get("/decisions/last", auth, (_req, res) => {
    const row = db
      .prepare("SELECT MAX(round_number) n FROM rounds WHERE status = 'processed'")
      .get() as { n: number | null };
    const roundNumber = row?.n ?? null;
    if (roundNumber === null) {
      const empty: LastRoundDecisionsDTO = { roundNumber: null, entries: [] };
      res.json(empty);
      return;
    }
    // ключ решения = ministryId (Decision.ministerId хранит ministryId)
    const byMinistry = new Map(
      getDecisionsForRound(db, roundNumber).map((d) => [d.ministerId, d]),
    );
    const dto: LastRoundDecisionsDTO = {
      roundNumber,
      entries: getMinistries(db).map((m) => ({
        ministryId: m.id,
        ministryName: m.name,
        isBot: m.isBot,
        decision: byMinistry.get(m.id) ?? null,
      })),
    };
    res.json(dto);
  });

  // Подача/правка решения за текущий раунд
  router.put("/decision", auth, (req, res) => {
    const user = req.user!;
    if (user.role !== "minister") {
      res.status(403).json({ error: "Решение подаёт только министр" });
      return;
    }
    if (!user.ministryId) {
      res.status(400).json({ error: "За вами не закреплено министерство" });
      return;
    }

    const { gameStatus, currentRound } = getGame(db);
    if (gameStatus !== "in_progress") {
      res.status(409).json({ error: "Игра не идёт" });
      return;
    }
    const rs = getRoundStatus(db, currentRound);
    if (rs === "processed") {
      res
        .status(409)
        .json({ error: "Раунд уже обработан, решение менять нельзя" });
      return;
    }
    // Во время обработки решения уже зафиксированы движком — не принимаем правки,
    // иначе PUT вернул бы 200, но изменение не попало бы в этот раунд.
    if (rs === "processing") {
      res.status(409).json({ error: "Раунд обрабатывается — решение закрыто" });
      return;
    }
    // Дедлайн хода авторитетен на сервере: после истечения приём решений закрыт,
    // даже если ведущий ещё не запустил обработку (клиентский таймер — лишь индикатор).
    if (deadlinePassed(db, currentRound)) {
      res.status(409).json({ error: "Время хода истекло — решение закрыто" });
      return;
    }

    const { errors, input } = validate(req.body, config.decisionMinLength);
    if (errors.length > 0 || !input) {
      res.status(400).json({ error: "Проверьте поля решения", fields: errors });
      return;
    }

    const decision = upsertDecision(db, currentRound, user.ministryId, input);
    // §6.2: если все живые министры сдали — раунд переходит в «готов к обработке».
    recomputeRoundReadiness(db, currentRound);
    res.status(200).json({ decision });
  });

  return router;
}
