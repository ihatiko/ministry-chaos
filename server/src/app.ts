import express, { type Express } from "express";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

export interface AppOptions {
  clientDir?: string;
}

export function createApp(options: AppOptions = {}): Express {
  const app = express();
  app.use(express.json());

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });

  if (options.clientDir && existsSync(options.clientDir)) {
    app.use(express.static(options.clientDir));
    app.get(/^(?!\/api).*/, (_req, res) => {
      res.sendFile(resolve(options.clientDir!, "index.html"));
    });
  }

  return app;
}
