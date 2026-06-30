// Абстракция над LLM. Провайдер выбирается по config.llmProvider.
export type LlmRole = "system" | "user" | "assistant";

export interface LlmMessage {
  role: LlmRole;
  content: string;
}

export interface LlmCompleteOpts {
  temperature?: number;
  maxTokens?: number;
}

export interface LlmProvider {
  // Вернуть текст ответа модели (для нас — строку с json-объектом).
  complete(messages: LlmMessage[], opts?: LlmCompleteOpts): Promise<string>;
}
