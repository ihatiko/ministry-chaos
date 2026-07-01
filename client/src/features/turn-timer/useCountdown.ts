import { useEffect, useState } from "react";

export interface Countdown {
  /** Миллисекунд до дедлайна (может быть отрицательным после истечения). */
  remainingMs: number;
  /** Дедлайн задан и уже прошёл. */
  expired: boolean;
  /** «M:SS» до истечения. */
  label: string;
  /** Есть ли активный дедлайн. */
  active: boolean;
}

function fmt(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

/**
 * Тикающий обратный отсчёт до ISO-дедлайна. Пересчитывается раз в секунду.
 * Возвращает нейтральное состояние, если дедлайн не задан.
 */
export function useCountdown(deadlineAt: string | null): Countdown {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!deadlineAt) return;
    setNow(Date.now()); // мгновенно синхронизируем при смене дедлайна
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [deadlineAt]);

  if (!deadlineAt) {
    return { remainingMs: 0, expired: false, label: "0:00", active: false };
  }
  const remainingMs = new Date(deadlineAt).getTime() - now;
  return {
    remainingMs,
    expired: remainingMs <= 0,
    label: fmt(remainingMs),
    active: true,
  };
}
