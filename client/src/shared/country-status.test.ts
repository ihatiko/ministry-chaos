import { describe, expect, it } from "vitest";
import {
  cityPalette,
  metricTone,
  ministryFireLevel,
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

  it("пожары: спокойные состояния (вкл. напряжение) не горят, огонь — от кризиса", () => {
    expect(cityPalette("prosperity").fires).toBe(0);
    expect(cityPalette("stability").fires).toBe(0);
    // Напряжение — стартовый фон первого раунда: без огня.
    expect(cityPalette("tension").fires).toBe(0);
    expect(cityPalette("collapse").fires).toBeGreaterThanOrEqual(4);
    expect(cityPalette("collapse").fires).toBeGreaterThan(
      cityPalette("crisis").fires,
    );
    expect(cityPalette("crisis").fires).toBeGreaterThan(
      cityPalette("tension").fires,
    );
    expect(cityPalette("collapse").ruins).toBeGreaterThan(
      cityPalette("prosperity").ruins,
    );
  });
});

describe("ministryFireLevel", () => {
  it("здоровое министерство (высокая репутация, без проблем) не горит", () => {
    expect(ministryFireLevel({ reputation: 80, problemsCount: 0 })).toBe(0);
    expect(ministryFireLevel({ reputation: 45, problemsCount: 1 })).toBe(0);
  });

  it("низкая репутация → здание горит", () => {
    expect(
      ministryFireLevel({ reputation: 20, problemsCount: 0 }),
    ).toBeGreaterThan(0.3);
    expect(
      ministryFireLevel({ reputation: 0, problemsCount: 0 }),
    ).toBeGreaterThan(0.9);
  });

  it("много проблем → здание горит даже при нормальной репутации", () => {
    expect(
      ministryFireLevel({ reputation: 60, problemsCount: 5 }),
    ).toBeGreaterThanOrEqual(1);
    expect(
      ministryFireLevel({ reputation: 60, problemsCount: 3 }),
    ).toBeGreaterThan(0.3);
  });
});
