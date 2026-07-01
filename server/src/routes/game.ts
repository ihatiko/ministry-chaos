import { Router } from "express";
import type Database from "better-sqlite3";
import type {
  GameStateDTO,
  Ministry,
  MinistryDetail,
  MinistrySummary,
} from "@moc/shared";
import type { AppConfig } from "../config.js";
import { requireAuth } from "../auth/middleware.js";
import {
  getGame,
  getMinistries,
  getMinistry,
  getRoundStatus,
} from "../game/game-repo.js";
import { getRoundDeadline } from "../game/timer-repo.js";
import { getLeaderboard } from "../game/capital-repo.js";
import { getMinisterHistory } from "../game/history-repo.js";

function toSummary(m: Ministry): MinistrySummary {
  return {
    id: m.id,
    name: m.name,
    isBot: m.isBot,
    enabled: m.enabled,
    reputation: m.state.reputation,
    influence: m.state.influence,
    visibility: m.state.visibility,
    problemsCount: m.state.problems.length,
  };
}

export function createGameRouter(db: Database.Database, config: AppConfig): Router {
  const router = Router();
  const auth = requireAuth(config.jwtSecret);

  // Состояние игры для текущего пользователя
  router.get("/game", auth, (req, res) => {
    const { country, gameStatus, currentRound, totalRounds } = getGame(db);
    const roundStatus =
      gameStatus === "setup" ? "setup" : getRoundStatus(db, currentRound) ?? "setup";

    const ministries = getMinistries(db).map(toSummary);
    const leaderboard = getLeaderboard(db);

    let ownMinistry: MinistryDetail | null = null;
    const user = req.user!;
    if (user.role === "minister" && user.ministryId) {
      const own = getMinistry(db, user.ministryId);
      // Министерство выключено из партии → министр в ней не участвует (ownMinistry=null).
      ownMinistry = own && own.enabled ? own : null;
    }

    const dto: GameStateDTO = {
      country,
      round: {
        number: currentRound,
        status: roundStatus,
        deadlineAt:
          gameStatus === "in_progress" &&
          (roundStatus === "collecting" || roundStatus === "ready")
            ? getRoundDeadline(db, currentRound)
            : null,
      },
      gameStatus,
      totalRounds,
      ministries,
      leaderboard,
      ownMinistry,
      decisionEditable:
        gameStatus === "in_progress" &&
        (roundStatus === "collecting" || roundStatus === "ready"),
    };
    res.json(dto);
  });

  // Детальная карточка министерства. Министр — только своё (иначе 403); админ — любое.
  router.get("/ministries/:id", auth, (req, res) => {
    const user = req.user!;
    const id = String(req.params.id);
    if (user.role === "minister" && user.ministryId !== id) {
      res.status(403).json({ error: "Доступно только своё министерство" });
      return;
    }
    const ministry = getMinistry(db, id);
    if (!ministry) {
      res.status(404).json({ error: "Министерство не найдено" });
      return;
    }
    res.json(ministry);
  });

  // История раундов для текущего пользователя (министр — со своими полями)
  router.get("/history", auth, (req, res) => {
    const user = req.user!;
    const history = getMinisterHistory(db, user.ministryId);
    res.json(history);
  });

  return router;
}
