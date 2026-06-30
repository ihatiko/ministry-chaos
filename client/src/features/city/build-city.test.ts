import { describe, expect, it } from "vitest";
import { scaleCount } from "./build-city.js";
import { cityPalette } from "../../shared/country-status.js";

describe("scaleCount", () => {
  it("масштабирует количество и перфом, и людностью", () => {
    expect(scaleCount(90, 1, 1, 6)).toBe(90);
    expect(scaleCount(90, 0.4, 1, 6)).toBe(36);
    expect(scaleCount(90, 1, 0.5, 6)).toBe(45);
  });

  it("не опускается ниже минимума", () => {
    expect(scaleCount(14, 0.4, 0.32, 2)).toBeGreaterThanOrEqual(2);
    expect(scaleCount(1, 0.1, 0.1, 3)).toBe(3);
  });

  it("в коллапсе жителей заметно меньше, чем в процветании", () => {
    const prosperity = scaleCount(90, 1, cityPalette("prosperity").density, 6);
    const collapse = scaleCount(90, 1, cityPalette("collapse").density, 6);
    expect(collapse).toBeLessThan(prosperity);
    expect(collapse).toBeLessThan(prosperity * 0.5);
  });
});
