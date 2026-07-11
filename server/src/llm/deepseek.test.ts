import { describe, it, expect, vi, beforeEach } from "vitest";

// Мокаем OpenAI-совместимый клиент: перехватываем конструктор и chat.completions.create.
const createMock = vi.fn();
const ctorMock = vi.fn();

vi.mock("openai", () => ({
  default: class {
    chat = { completions: { create: createMock } };
    constructor(opts: unknown) {
      ctorMock(opts);
    }
  },
}));

// Импорт после vi.mock, чтобы провайдер увидел мок.
const { DeepSeekProvider } = await import("./deepseek.js");

describe("DeepSeekProvider", () => {
  beforeEach(() => {
    createMock.mockReset();
    ctorMock.mockReset();
  });

  it("передаёт apiKey и baseURL в клиент при создании", () => {
    new DeepSeekProvider("secret-key", "deepseek-v4-flash");
    expect(ctorMock).toHaveBeenCalledWith({
      apiKey: "secret-key",
      baseURL: "https://api.deepseek.com",
    });
  });

  it("вызывает completions.create с моделью, json_object и дефолтной температурой", async () => {
    createMock.mockResolvedValue({
      choices: [{ message: { content: "{\"ok\":true}" } }],
    });
    const p = new DeepSeekProvider("k", "deepseek-v4-flash");
    const out = await p.complete([{ role: "user", content: "привет" }]);

    expect(out).toBe("{\"ok\":true}");
    const arg = createMock.mock.calls[0][0];
    expect(arg.model).toBe("deepseek-v4-flash");
    expect(arg.response_format).toEqual({ type: "json_object" });
    expect(arg.temperature).toBe(0.7);
    expect(arg.messages).toEqual([{ role: "user", content: "привет" }]);
    // max_tokens не передаётся, если не задан.
    expect("max_tokens" in arg).toBe(false);
  });

  it("прокидывает temperature и max_tokens из opts", async () => {
    createMock.mockResolvedValue({ choices: [{ message: { content: "x" } }] });
    const p = new DeepSeekProvider("k", "m");
    await p.complete([{ role: "user", content: "a" }], {
      temperature: 0.1,
      maxTokens: 256,
    });
    const arg = createMock.mock.calls[0][0];
    expect(arg.temperature).toBe(0.1);
    expect(arg.max_tokens).toBe(256);
  });

  it("возвращает пустую строку, если модель не дала content", async () => {
    createMock.mockResolvedValue({ choices: [] });
    const p = new DeepSeekProvider("k", "m");
    expect(await p.complete([{ role: "user", content: "a" }])).toBe("");
  });

  it("не подавляет сетевую ошибку клиента", async () => {
    createMock.mockRejectedValue(new Error("network down"));
    const p = new DeepSeekProvider("k", "m");
    await expect(
      p.complete([{ role: "user", content: "a" }]),
    ).rejects.toThrow(/network down/);
  });
});
