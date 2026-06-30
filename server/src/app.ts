import express, { type Express } from "express";
import type Database from "better-sqlite3";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import type { AppConfig } from "./config.js";
import { createAuthRouter } from "./routes/auth.js";
import { createGameRouter } from "./routes/game.js";
import { createDecisionRouter } from "./routes/decision.js";

export interface AppOptions {
  db: Database.Database;
  config: AppConfig;
  clientDir?: string;
}

export function createApp(options: AppOptions): Express {
  const { db, config, clientDir } = options;
  const app = express();
  app.use(express.json());

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });

  // API авторизации — до статики
  app.use("/api/auth", createAuthRouter(db, config));

  // API чтения состояния игры — после auth, до статики
  app.use("/api", createGameRouter(db, config));

  // API формы решения министра — после auth, до статики
  app.use("/api", createDecisionRouter(db, config));

  if (clientDir && existsSync(clientDir)) {
    app.use(express.static(clientDir));
    app.get(/^(?!\/api).*/, (_req, res) => {
      res.sendFile(resolve(clientDir, "index.html"));
    });
  }

  return app;
}
