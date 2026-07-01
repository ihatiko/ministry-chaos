import { useEffect, useRef, useState } from "react";

function reducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  return Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
}

/**
 * Плавно «докручивает» число от прежнего значения к новому (ease-out) за duration.
 * При смене цели анимируется; при prefers-reduced-motion / отсутствии rAF —
 * сразу отдаёт целевое значение (безопасно для тестов).
 */
export function useCountUp(target: number, duration = 650): number {
  const [display, setDisplay] = useState(target);
  const fromRef = useRef(target);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const from = fromRef.current;
    if (from === target) return;
    if (reducedMotion() || typeof requestAnimationFrame === "undefined") {
      fromRef.current = target;
      setDisplay(target);
      return;
    }
    const start =
      typeof performance !== "undefined" ? performance.now() : Date.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3); // ease-out cubic
      setDisplay(Math.round(from + (target - from) * eased));
      if (t < 1) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        fromRef.current = target;
      }
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [target, duration]);

  return display;
}
