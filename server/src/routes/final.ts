import { Router } from "express";
import type Database from "better-sqlite3";
import type { FinalReport } from "@moc/shared";
import type { AppConfig } from "../config.js";
import { requireAuth } from "../auth/middleware.js";
import { getGame } from "../game/game-repo.js";

// Чтение финального отчёта — доступно любому авторизованному (министр и ведущий).
export function createFinalRouter(db: Database.Database, config: AppConfig): Router {
  const router = Router();
  const auth = requireAuth(config.jwtSecret);

  router.get("/final", auth, (_req, res) => {
    const { gameStatus } = getGame(db);
    if (gameStatus !== "finalized") {
      res.status(404).json({ error: "Игра не финализирована" });
      return;
    }
    const row = db
      .prepare("SELECT report FROM final_report WHERE id = 1")
      .get() as { report: string } | undefined;
    if (!row) {
      res.status(404).json({ error: "Игра не финализирована" });
      return;
    }
    const report = JSON.parse(row.report) as FinalReport;
    res.json({ report });
  });

  return router;
}
