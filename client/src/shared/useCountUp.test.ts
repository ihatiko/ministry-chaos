import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useCountUp } from "./useCountUp.js";

describe("useCountUp", () => {
  beforeEach(() => {
    // Гарантируем «нормальный» режим: анимация включена (не reduced-motion).
    vi.stubGlobal("matchMedia", (q: string) => ({
      matches: false,
      media: q,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("стартует с целевого значения и сразу его отдаёт, если target не меняется", () => {
    const { result } = renderHook(() => useCountUp(42));
    expect(result.current).toBe(42);
  });

  it("при reduced-motion отдаёт цель мгновенно, без анимации", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
    const { result, rerender } = renderHook(({ t }) => useCountUp(t), {
      initialProps: { t: 0 },
    });
    act(() => rerender({ t: 100 }));
    expect(result.current).toBe(100);
  });

  it("без requestAnimationFrame отдаёт цель мгновенно (безопасно для SSR/тестов)", () => {
    const orig = globalThis.requestAnimationFrame;
    // @ts-expect-error — намеренно убираем rAF
    delete globalThis.requestAnimationFrame;
    try {
      const { result, rerender } = renderHook(({ t }) => useCountUp(t), {
        initialProps: { t: 10 },
      });
      act(() => rerender({ t: 55 }));
      expect(result.current).toBe(55);
    } finally {
      globalThis.requestAnimationFrame = orig;
    }
  });

  it("анимирует к цели по кадрам rAF (ease-out, монотонно вверх)", () => {
    let cb: FrameRequestCallback | null = null;
    let now = 1000;
    vi.stubGlobal("requestAnimationFrame", (fn: FrameRequestCallback) => {
      cb = fn;
      return 1;
    });
    vi.stubGlobal("cancelAnimationFrame", () => {});
    vi.stubGlobal("performance", { now: () => now });

    const { result, rerender } = renderHook(({ t }) => useCountUp(t, 600), {
      initialProps: { t: 0 },
    });
    act(() => rerender({ t: 100 }));

    // Полкадра
    now = 1300;
    act(() => cb?.(now));
    const mid = result.current;
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThanOrEqual(100);

    // Завершение
    now = 1600;
    act(() => cb?.(now));
    expect(result.current).toBe(100);
  });

  it("НЕ прыгает назад при смене цели в середине анимации (регресс-баг)", () => {
    let cb: FrameRequestCallback | null = null;
    let now = 0;
    vi.stubGlobal("requestAnimationFrame", (fn: FrameRequestCallback) => {
      cb = fn;
      return 1;
    });
    vi.stubGlobal("cancelAnimationFrame", () => {});
    vi.stubGlobal("performance", { now: () => now });

    const { result, rerender } = renderHook(({ t }) => useCountUp(t, 600), {
      initialProps: { t: 0 },
    });

    // Цель 0→100, докрутили до середины.
    act(() => rerender({ t: 100 }));
    now = 300;
    act(() => cb?.(now));
    const mid = result.current;
    expect(mid).toBeGreaterThan(0);

    // Новая цель приходит в середине анимации — значение НЕ должно упасть ниже текущего.
    act(() => rerender({ t: 300 }));
    now = 350;
    act(() => cb?.(now));
    expect(result.current).toBeGreaterThanOrEqual(mid);
  });
});
