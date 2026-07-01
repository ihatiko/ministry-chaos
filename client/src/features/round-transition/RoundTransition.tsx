import { useEffect } from "react";
import "./round-transition.css";

/** Полноэкранная заставка «РАУНД N» — красный штамп в стиле кнопки-визы. */
export function RoundTransition({
  round,
  onDone,
}: {
  round: number;
  onDone: () => void;
}) {
  useEffect(() => {
    const t = setTimeout(onDone, 2200);
    return () => clearTimeout(t);
  }, [round, onDone]);

  return (
    <div
      className="rt"
      role="dialog"
      aria-label={`Раунд ${round}`}
      onClick={onDone}
    >
      <div className="rt__stamp">Раунд {round}</div>
    </div>
  );
}
