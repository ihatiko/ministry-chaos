import { useCountdown } from "./useCountdown.js";
import "./turn-timer.css";

interface TurnTimerProps {
  deadlineAt: string | null;
  /** Порог «срочности» в секундах — ниже него таймер краснеет. */
  urgentSec?: number;
}

/** Компактный обратный отсчёт до конца хода (⏱ M:SS). Скрыт без дедлайна. */
export function TurnTimer({ deadlineAt, urgentSec = 60 }: TurnTimerProps) {
  const cd = useCountdown(deadlineAt);
  if (!cd.active) return null;
  const urgent = cd.remainingMs <= urgentSec * 1000;
  const cls =
    "turn-timer" +
    (cd.expired ? " turn-timer--out" : urgent ? " turn-timer--urgent" : "");
  return (
    <span className={cls} role="timer" aria-label="Время до конца хода">
      <span className="turn-timer__ic" aria-hidden="true">
        ⏱
      </span>
      {cd.expired ? "время вышло" : cd.label}
    </span>
  );
}
