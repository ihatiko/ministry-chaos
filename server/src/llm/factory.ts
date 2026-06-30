import type { AppConfig } from "../config.js";
import type { LlmProvider } from "./provider.js";
import { DeepSeekProvider } from "./deepseek.js";

// Фабрика провайдера по config.llmProvider.
export function createProvider(config: AppConfig): LlmProvider {
  switch (config.llmProvider) {
    case "deepseek":
      return new DeepSeekProvider(config.deepseekApiKey, config.deepseekModel);
    default:
      throw new Error(`Неизвестный LLM-провайдер: ${config.llmProvider}`);
  }
}
