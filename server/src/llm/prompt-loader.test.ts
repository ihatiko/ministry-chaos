import { describe, it, expect } from "vitest";
import { loadPrompt } from "./prompt-loader.js";

describe("prompt-loader", () => {
  it("читает системный промпт мастера из файла", () => {
    const text = loadPrompt("game-master.system.md");
    expect(text).toContain("игровой мастер");
    expect(text.length).toBeGreaterThan(100);
  });

  it("подставляет плейсхолдер {{round_number}}", () => {
    const text = loadPrompt("process-round.user.md", { round_number: "7" });
    expect(text).toContain("Обработка раунда 7");
    expect(text).not.toContain("{{round_number}}");
  });

  it("неуказанные плейсхолдеры остаются нетронутыми", () => {
    const text = loadPrompt("process-round.user.md", { round_number: "1" });
    expect(text).toContain("{{country_name}}");
  });
});
