import { describe, it, expect } from "vitest";
import { MockProvider } from "./mock.js";

describe("MockProvider", () => {
  it("отдаёт ответы по очереди и записывает вызовы", async () => {
    const p = new MockProvider(["первый", "второй"]);
    expect(await p.complete([{ role: "user", content: "a" }])).toBe("первый");
    expect(await p.complete([{ role: "user", content: "b" }])).toBe("второй");
    expect(p.calls).toHaveLength(2);
    expect(p.calls[0].messages[0].content).toBe("a");
  });

  it("бросает, когда ответы закончились", async () => {
    const p = new MockProvider([]);
    await expect(p.complete([{ role: "user", content: "x" }])).rejects.toThrow();
  });
});
