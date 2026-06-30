import { describe, it, expect } from "vitest";
import { loadConfig } from "./config.js";

describe("loadConfig", () => {
  it("бросает ошибку, если JWT_SECRET не задан", () => {
    expect(() => loadConfig({ JWT_SECRET: undefined })).toThrow(/JWT_SECRET/);
  });

  it("возвращает конфиг с дефолтами при заданном JWT_SECRET", () => {
    const cfg = loadConfig({ JWT_SECRET: "x" });
    expect(cfg.port).toBe(3000);
    expect(cfg.dbPath).toBe("./data/game.db");
    expect(cfg.llmProvider).toBe("deepseek");
    expect(cfg.decisionMinLength).toBe(10);
  });
});
