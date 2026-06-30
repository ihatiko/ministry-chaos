import type { ReactNode } from "react";

/** Нейтральная плашка-чип (например, «Месяц 03 / 12»). */
export function Pill({ children }: { children: ReactNode }) {
  return <span className="pill">{children}</span>;
}

interface StatPillProps {
  /** Семантический тон: цвет пилла и точки. */
  tone: "good" | "warn" | "bad";
  children: ReactNode;
}

/** Статус-пилл с мерцающей точкой — отражает настроение страны. */
export function StatPill({ tone, children }: StatPillProps) {
  return (
    <span className={`statpill statpill--${tone}`}>
      <span className="statpill__dot" />
      {children}
    </span>
  );
}
