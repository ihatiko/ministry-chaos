import { describe, it, expect, beforeEach } from "vitest";
import { renderHook } from "@testing-library/react";
import { useRoundTransition } from "./useRoundTransition.js";

describe("useRoundTransition", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("dismiss — стабильная ссылка между рендерами (иначе таймер авто-скрытия сбрасывается)", () => {
    const { result, rerender } = renderHook(
      ({ r }) => useRoundTransition(r, "in_progress"),
      { initialProps: { r: 1 } },
    );
    const first = result.current.dismiss;
    rerender({ r: 1 });
    rerender({ r: 1 });
    expect(result.current.dismiss).toBe(first);
  });

  it("undefined статус (идёт загрузка) — не трогает seen и не показывает заставку", () => {
    localStorage.setItem("moc_seen_round", "5");
    const { result } = renderHook(() => useRoundTransition(3, undefined));
    expect(result.current.shownRound).toBeNull();
    expect(localStorage.getItem("moc_seen_round")).toBe("5"); // не стёрли
  });

  it("фаза setup сбрасывает seen — у новой партии снова играют заставки", () => {
    localStorage.setItem("moc_seen_round", "12");
    renderHook(() => useRoundTransition(0, "setup"));
    expect(localStorage.getItem("moc_seen_round")).toBe("0");
  });

  it("новый раунд (currentRound > seen) — показывает заставку и запоминает раунд", () => {
    localStorage.setItem("moc_seen_round", "1");
    const { result } = renderHook(() => useRoundTransition(2, "in_progress"));
    expect(result.current.shownRound).toBe(2);
    expect(localStorage.getItem("moc_seen_round")).toBe("2");
  });
});
