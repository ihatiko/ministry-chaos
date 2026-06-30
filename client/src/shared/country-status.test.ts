import { describe, expect, it } from "vitest";
import {
  cityPalette,
  metricTone,
  moodTone,
  resolveMood,
} from "./country-status.js";

describe("resolveMood", () => {
  it("сводит нарратив к настроению по ключевым словам", () => {
    expect(resolveMood("напряжение")).toBe("tension");
    expect(resolveMood("Системный кризис в регионах")).toBe("crisis");
    expect(resolveMood("Полный коллапс и развал")).toBe("collapse");
    expect(resolveMood("Эпоха процветания")).toBe("prosperity");
    expect(resolveMood("Спокойная стабильность")).toBe("stability");
  });

  it("по умолчанию — стабильность", () => {
    expect(resolveMood("нечто непонятное")).toBe("stability");
  });
});

describe("moodTone", () => {
  it("красит кризис и коллапс в bad, напряжение в warn", () => {
    expect(moodTone("crisis").tone).toBe("bad");
    expect(moodTone("collapse").tone).toBe("bad");
    expect(moodTone("tension").tone).toBe("warn");
    expect(moodTone("prosperity").tone).toBe("good");
  });
});

describe("metricTone", () => {
  it("высокий показатель — good, низкий — bad", () => {
    expect(metricTone(57)).toBe("good");
    expect(metricTone(48)).toBe("warn");
    expect(metricTone(39)).toBe("bad");
  });
});

describe("cityPalette", () => {
  it("в коллапсе город темнее и гуще смог, чем в процветании", () => {
    const collapse = cityPalette("collapse");
    const prosperity = cityPalette("prosperity");
    expect(collapse.smokeStacks).toBeGreaterThan(prosperity.smokeStacks);
    expect(collapse.density).toBeLessThan(prosperity.density);
    expect(collapse.litWindows).toBeLessThan(prosperity.litWindows);
  });
});
