import { describe, it, expect } from "vitest";
import { renderHook } from "@testing-library/react";
import { useCountdown } from "./useCountdown.js";

describe("useCountdown", () => {
  it("без дедлайна — неактивен", () => {
    const { result } = renderHook(() => useCountdown(null));
    expect(result.current.active).toBe(false);
    expect(result.current.expired).toBe(false);
  });

  it("будущий дедлайн: активен, не истёк, формат M:SS", () => {
    const future = new Date(Date.now() + 125_000).toISOString(); // ~2:05
    const { result } = renderHook(() => useCountdown(future));
    expect(result.current.active).toBe(true);
    expect(result.current.expired).toBe(false);
    expect(result.current.label).toMatch(/^2:0[0-5]$/);
  });

  it("прошедший дедлайн: expired=true", () => {
    const past = new Date(Date.now() - 5_000).toISOString();
    const { result } = renderHook(() => useCountdown(past));
    expect(result.current.active).toBe(true);
    expect(result.current.expired).toBe(true);
    expect(result.current.label).toBe("0:00");
  });
});
