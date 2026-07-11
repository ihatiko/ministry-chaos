import { describe, it, expect } from "vitest";
import { createProvider } from "./factory.js";
import { DeepSeekProvider } from "./deepseek.js";
import type { AppConfig } from "../config.js";

const baseConfig: AppConfig = {
  port: 3000,
  dbPath: ":memory:",
  jwtSecret: "s",
  llmProvider: "deepseek",
  deepseekApiKey: "k",
  deepseekModel: "deepseek-v4-flash",
  decisionMinLength: 10,
};

describe("createProvider", () => {
  it("создаёт DeepSeekProvider для llmProvider=deepseek", () => {
    const provider = createProvider(baseConfig);
    expect(provider).toBeInstanceOf(DeepSeekProvider);
  });

  it("бросает понятную ошибку для неизвестного провайдера", () => {
    expect(() =>
      createProvider({ ...baseConfig, llmProvider: "gpt-9000" }),
    ).toThrow(/Неизвестный LLM-провайдер: gpt-9000/);
  });
});
