import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, renderHook } from "@testing-library/react";
import { RoundTransition } from "./RoundTransition.js";
import { useRoundTransition } from "./useRoundTransition.js";

describe("RoundTransition", () => {
  beforeEach(() => localStorage.clear());

  it("рендерит «Раунд N» и закрывается по клику", () => {
    const onDone = vi.fn();
    render(<RoundTransition round={3} onDone={onDone} />);
    expect(screen.getByText("Раунд 3")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("dialog"));
    expect(onDone).toHaveBeenCalled();
  });

  it("useRoundTransition показывает при росте раунда, но не при неизменном", () => {
    localStorage.setItem("moc_seen_round", "1");
    const { result, rerender } = renderHook(
      ({ r, s }: { r: number; s: string }) => useRoundTransition(r, s),
      { initialProps: { r: 1, s: "in_progress" } },
    );
    expect(result.current.shownRound).toBeNull(); // 1 не больше 1

    rerender({ r: 2, s: "in_progress" });
    expect(result.current.shownRound).toBe(2); // раунд вырос
    expect(localStorage.getItem("moc_seen_round")).toBe("2");
  });

  it("useRoundTransition не показывает вне in_progress", () => {
    const { result } = renderHook(() => useRoundTransition(1, "setup"));
    expect(result.current.shownRound).toBeNull();
  });
});
