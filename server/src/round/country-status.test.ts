import { describe, it, expect } from "vitest";
import type { CountryMetrics } from "@moc/shared";
import { computeCountryStatus } from "./country-status.js";

// Все 8 показателей в одно значение — удобно бить по бакетам (0 проблем → штраф 0)
function flat(v: number): CountryMetrics {
  return {
    economy: v, trust: v, quality_of_life: v, security: v,
    infrastructure: v, ecology: v, international: v, governance: v,
  };
}

describe("computeCountryStatus — бакеты по среднему", () => {
  it.each([
    [80, "процветание"],
    [70, "стабильность"],
    [50, "напряжение"],
    [40, "управляемый кризис"],
    [25, "системный кризис"],
    [10, "коллапс"],
  ])("avg=%i, без проблем → %s", (v, expected) => {
    expect(computeCountryStatus(flat(v), 0)).toBe(expected);
  });

  it("границы порогов точные (>= нижней границы бакета)", () => {
    expect(computeCountryStatus(flat(78), 0)).toBe("процветание");
    expect(computeCountryStatus(flat(62), 0)).toBe("стабильность");
    expect(computeCountryStatus(flat(47), 0)).toBe("напряжение");
    expect(computeCountryStatus(flat(33), 0)).toBe("управляемый кризис");
    expect(computeCountryStatus(flat(18), 0)).toBe("системный кризис");
    expect(computeCountryStatus(flat(17), 0)).toBe("коллапс");
  });
});

describe("computeCountryStatus — штраф за кризисы", () => {
  it("проблемы снижают score (cap 12 при ≥8 проблемах)", () => {
    // avg 50, 8 проблем → штраф min(12, 12)=12 → score 38 → управляемый кризис
    expect(computeCountryStatus(flat(50), 8)).toBe("управляемый кризис");
    // cap: 20 проблем тоже даёт штраф 12 (не больше), score 38
    expect(computeCountryStatus(flat(50), 20)).toBe("управляемый кризис");
  });

  it("обрушенные метрики → коллапс", () => {
    expect(computeCountryStatus(flat(10), 4)).toBe("коллапс");
  });

  it("сид-метрики (52/46/50/57/42/39/51/48) при 4 проблемах", () => {
    const seed: CountryMetrics = {
      economy: 52, trust: 46, quality_of_life: 50, security: 57,
      infrastructure: 42, ecology: 39, international: 51, governance: 48,
    };
    // avg 48.125 − штраф 6 = 42.125 → 'управляемый кризис' по заданной формуле.
    // ВНИМАНИЕ: подсказка ведущего ждала 'напряжение' — расхождение вынесено в отчёт.
    expect(computeCountryStatus(seed, 4)).toBe("управляемый кризис");
    // Без штрафа (0 проблем) те же метрики дают 'напряжение' (score 48.125).
    expect(computeCountryStatus(seed, 0)).toBe("напряжение");
  });
});
