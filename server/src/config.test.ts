import { describe, it, expect } from "vitest";
import { loadConfig } from "./config.js";

describe("loadConfig", () => {
  const SECRET = "x".repeat(32); // валидный секрет ≥32 символов

  it("бросает ошибку, если JWT_SECRET не задан", () => {
    expect(() => loadConfig({ JWT_SECRET: undefined })).toThrow(/JWT_SECRET/);
  });

  it("бросает ошибку, если JWT_SECRET короче 32 символов", () => {
    expect(() => loadConfig({ JWT_SECRET: "слишком-короткий" })).toThrow(/JWT_SECRET/);
    expect(() => loadConfig({ JWT_SECRET: "x".repeat(31) })).toThrow(/JWT_SECRET/);
  });

  it("принимает JWT_SECRET ровно 32 символа", () => {
    expect(loadConfig({ JWT_SECRET: "x".repeat(32) }).jwtSecret).toHaveLength(32);
  });

  it("возвращает конфиг с дефолтами при заданном JWT_SECRET", () => {
    const cfg = loadConfig({ JWT_SECRET: SECRET });
    expect(cfg.port).toBe(3000);
    expect(cfg.dbPath).toBe("./data/game.db");
    expect(cfg.llmProvider).toBe("deepseek");
    expect(cfg.decisionMinLength).toBe(10);
  });

  it("подхватывает числовые env-переменные", () => {
    const cfg = loadConfig({ JWT_SECRET: SECRET, PORT: "8080", DECISION_MIN_LENGTH: "25" });
    expect(cfg.port).toBe(8080);
    expect(cfg.decisionMinLength).toBe(25);
  });

  it("НЕ пропускает NaN в PORT — откатывается на дефолт 3000", () => {
    const cfg = loadConfig({ JWT_SECRET: SECRET, PORT: "не-число" });
    expect(cfg.port).toBe(3000);
  });

  it("НЕ пропускает NaN в DECISION_MIN_LENGTH — иначе валидация длины молча отключится", () => {
    const cfg = loadConfig({ JWT_SECRET: SECRET, DECISION_MIN_LENGTH: "abc" });
    expect(cfg.decisionMinLength).toBe(10);
    expect(Number.isFinite(cfg.decisionMinLength)).toBe(true);
  });

  it("отвергает неположительный DECISION_MIN_LENGTH", () => {
    expect(loadConfig({ JWT_SECRET: SECRET, DECISION_MIN_LENGTH: "0" }).decisionMinLength).toBe(10);
    expect(loadConfig({ JWT_SECRET: SECRET, DECISION_MIN_LENGTH: "-5" }).decisionMinLength).toBe(10);
  });
});
