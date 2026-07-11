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
  // Текущее отображаемое значение — источник старта для новой анимации. Обновляем
  // на КАЖДОМ кадре, иначе при смене цели в середине анимации (частый поллинг метрик)
  // новая анимация стартовала бы со старого «from» и число прыгало бы назад.
  const displayRef = useRef(target);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const from = displayRef.current;
    if (from === target) return;
    if (reducedMotion() || typeof requestAnimationFrame === "undefined") {
      displayRef.current = target;
      setDisplay(target);
      return;
    }
    const start =
      typeof performance !== "undefined" ? performance.now() : Date.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3); // ease-out cubic
      const value = Math.round(from + (target - from) * eased);
      displayRef.current = value;
      setDisplay(value);
      if (t < 1) {
        rafRef.current = requestAnimationFrame(tick);
      }
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [target, duration]);

  return display;
}
