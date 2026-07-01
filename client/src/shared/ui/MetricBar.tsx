import { metricTone } from "../country-status.js";
import { useCountUp } from "../useCountUp.js";

interface MetricBarProps {
  label: string;
  value: number;
  /** Изменение по итогам последнего раунда (±). 0/undefined — не показываем. */
  delta?: number;
}

function signed(n: number): string {
  return n > 0 ? `+${n}` : `−${Math.abs(n)}`;
}

/** Показатель страны 0..100: подпись, значение (с count-up), дельта и цветной бар. */
export function MetricBar({ label, value, delta }: MetricBarProps) {
  const shown = useCountUp(value);
  const tone = metricTone(value);
  const width = `${Math.max(0, Math.min(100, value))}%`;
  const showDelta = typeof delta === "number" && delta !== 0;
  return (
    <div className="metricbar">
      <div className="metricbar__k">
        <span>{label}</span>
        <div className="metricbar__val">
          <b>{shown}</b>
          {showDelta && (
            <span
              className={
                "metricbar__delta metricbar__delta--" +
                (delta > 0 ? "up" : "dn")
              }
              title={`За прошлый раунд: ${signed(delta)}`}
            >
              {delta > 0 ? "▲" : "▼"} {signed(delta)}
            </span>
          )}
        </div>
      </div>
      <div className="metricbar__track">
        <div
          className={`metricbar__fill metricbar__fill--${tone}`}
          style={{ width }}
        />
      </div>
    </div>
  );
}
