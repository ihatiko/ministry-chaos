import express, {
  type Express,
  type Request,
  type Response,
  type NextFunction,
} from "express";
import type Database from "better-sqlite3";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import type { AppConfig } from "./config.js";
import type { LlmProvider } from "./llm/provider.js";
import { createProvider } from "./llm/factory.js";
import { createAuthRouter } from "./routes/auth.js";
import { createGameRouter } from "./routes/game.js";
import { createDecisionRouter } from "./routes/decision.js";
import { createAdminRouter } from "./routes/admin.js";
import { createFinalRouter } from "./routes/final.js";

export interface AppOptions {
  db: Database.Database;
  config: AppConfig;
  clientDir?: string;
  // LLM-провайдер для обработки раунда. В тестах — MockProvider; в проде
  // не передаётся и создаётся лениво из config (см. createProvider).
  provider?: LlmProvider;
}

export function createApp(options: AppOptions): Express {
  const { db, config, clientDir } = options;
  const app = express();
  app.use(express.json());

  // Провайдер резолвится лениво: реальный DeepSeek-клиент создаётся только
  // при первой обработке раунда, чтобы тесты без ключа не падали на старте.
  let resolvedProvider = options.provider;
  const getProvider = (): LlmProvider => {
    if (!resolvedProvider) resolvedProvider = createProvider(config);
    return resolvedProvider;
  };

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });

  // API авторизации — до статики
  app.use("/api/auth", createAuthRouter(db, config));

  // API чтения состояния игры — после auth, до статики
  app.use("/api", createGameRouter(db, config));

  // API формы решения министра — после auth, до статики
  app.use("/api", createDecisionRouter(db, config));

  // API ведущего (админка) — после auth, до статики
  app.use("/api/admin", createAdminRouter(db, config, getProvider));

  // API чтения финального отчёта (любая роль) — после auth, до статики
  app.use("/api", createFinalRouter(db, config));

  if (clientDir && existsSync(clientDir)) {
    app.use(express.static(clientDir));
    app.get(/^(?!\/api).*/, (_req, res) => {
      res.sendFile(resolve(clientDir, "index.html"));
    });
  }

  // Глобальный обработчик ошибок — последним в цепочке. Синхронный throw в любом
  // хендлере (напр. повреждённый JSON в БД) или битое тело запроса не должны ронять
  // сервер и НЕ должны утекать стектрейсом клиенту (важно вне NODE_ENV=production,
  // где дефолтный обработчик Express печатает стек в ответ).
  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    // Ошибки разбора тела body-parser'ом (невалидный JSON) → 400, а не 500.
    const e = err as { type?: string; status?: number; statusCode?: number };
    const isBodyParse =
      e?.type === "entity.parse.failed" ||
      ((e?.status === 400 || e?.statusCode === 400) && err instanceof SyntaxError);
    if (isBodyParse) {
      res.status(400).json({ error: "Некорректное тело запроса" });
      return;
    }
    // Логируем детали на сервере (для диагностики), клиенту — только generic-текст.
    console.error("Необработанная ошибка запроса:", err);
    res.status(500).json({ error: "Внутренняя ошибка сервера" });
  });

  return app;
}
