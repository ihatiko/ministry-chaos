import OpenAI from "openai";
import type { LlmCompleteOpts, LlmMessage, LlmProvider } from "./provider.js";

// DeepSeek через OpenAI-совместимый клиент. DeepSeek поддерживает только
// response_format json_object (не strict json-schema) — поэтому несущая
// конструкция надёжности это zod-валидация + repair на стороне движка.
export class DeepSeekProvider implements LlmProvider {
  private client: OpenAI;

  constructor(
    apiKey: string,
    private model: string,
    baseURL = "https://api.deepseek.com",
  ) {
    this.client = new OpenAI({ apiKey, baseURL });
  }

  async complete(messages: LlmMessage[], opts?: LlmCompleteOpts): Promise<string> {
    const res = await this.client.chat.completions.create({
      model: this.model,
      messages,
      response_format: { type: "json_object" },
      temperature: opts?.temperature ?? 0.7,
      ...(opts?.maxTokens != null ? { max_tokens: opts.maxTokens } : {}),
    });
    return res.choices[0]?.message?.content ?? "";
  }
}
