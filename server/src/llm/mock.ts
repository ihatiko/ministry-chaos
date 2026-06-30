import type { LlmCompleteOpts, LlmMessage, LlmProvider } from "./provider.js";

// Детерминированный провайдер для тестов: отдаёт заранее заданные строки по очереди
// и сохраняет историю вызовов. Реальных сетевых вызовов не делает.
export class MockProvider implements LlmProvider {
  public readonly calls: Array<{ messages: LlmMessage[]; opts?: LlmCompleteOpts }> = [];
  private queue: string[];

  constructor(responses: string[]) {
    this.queue = [...responses];
  }

  async complete(messages: LlmMessage[], opts?: LlmCompleteOpts): Promise<string> {
    this.calls.push({ messages, opts });
    if (this.queue.length === 0) {
      throw new Error("MockProvider: заранее заданные ответы закончились");
    }
    return this.queue.shift()!;
  }
}
