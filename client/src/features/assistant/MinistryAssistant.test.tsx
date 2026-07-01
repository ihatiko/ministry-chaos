import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, act } from "@testing-library/react";
import { MinistryAssistant } from "./MinistryAssistant.js";
import { MINISTRY_PHRASES } from "./ministry-phrases.js";

describe("MinistryAssistant", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("выскакивает через ~14с и показывает реплику своего министерства", () => {
    render(<MinistryAssistant ministryId="digital" />);
    // до первого таймаута — не видно
    const dialogEarly = screen.getByLabelText("Помощник министра");
    expect(dialogEarly.parentElement).not.toHaveClass("asst--in");

    act(() => {
      vi.advanceTimersByTime(14_000);
    });

    const wrap = screen.getByLabelText("Помощник министра").parentElement!;
    expect(wrap).toHaveClass("asst--in");
    // текст — одна из фраз министерства цифры или общих (проверим, что непусто)
    const bubble = wrap.querySelector(".asst__bubble");
    expect(bubble?.textContent?.trim().length ?? 0).toBeGreaterThan(0);
  });

  it("через ~7с показа прячется", () => {
    render(<MinistryAssistant ministryId="health" />);
    act(() => {
      vi.advanceTimersByTime(14_000);
    });
    const wrap = screen.getByLabelText("Помощник министра").parentElement!;
    expect(wrap).toHaveClass("asst--in");
    act(() => {
      vi.advanceTimersByTime(7_000);
    });
    expect(wrap).not.toHaveClass("asst--in");
  });

  it("банк фраз — не меньше 100 и есть пул для каждого из 18 министерств", () => {
    expect(Object.keys(MINISTRY_PHRASES)).toHaveLength(18);
    const total = Object.values(MINISTRY_PHRASES).reduce(
      (n, arr) => n + arr.length,
      0,
    );
    expect(total).toBeGreaterThanOrEqual(100);
  });
});
