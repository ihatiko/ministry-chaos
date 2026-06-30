import { metricTone } from "../country-status.js";

interface MetricBarProps {
  label: string;
  value: number;
}

/** Показатель страны 0..100: подпись, значение и цветной бар по тону. */
export function MetricBar({ label, value }: MetricBarProps) {
  const tone = metricTone(value);
  const width = `${Math.max(0, Math.min(100, value))}%`;
  return (
    <div className="metricbar">
      <div className="metricbar__k">
        <span>{label}</span>
        <b>{value}</b>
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
