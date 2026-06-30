import type {
  CountryMetricKey,
  HistoryEntry,
  MinistrySummary,
} from "@moc/shared";
import { COUNTRY_METRIC_LABELS } from "../../shared/country-status.js";
import "./history.css";

interface HistoryTimelineProps {
  entries: HistoryEntry[];
  /** Министерства из GET /api/game — на будущее для резолва имён. */
  ministries: MinistrySummary[];
  /** id министра текущего пользователя — для подсветки в рейтинг-снимке. */
  ownMinisterId?: string | null;
  /** Сколько строк рейтинга показывать на раунд. */
  topN?: number;
}

// Форма изменения своего министерства (HistoryEntry.ownMinistryChange — unknown в типе).
interface OwnChange {
  summary?: string;
  reputation?: number;
  influence?: number;
  visibility?: number;
  metrics?: Record<string, number>;
}

function signed(n: number): string {
  if (n > 0) return `+${n}`;
  if (n < 0) return `−${Math.abs(n)}`;
  return "0";
}

function deltaTone(n: number): string {
  if (n > 0) return "tl__delta--up";
  if (n < 0) return "tl__delta--dn";
  return "tl__delta--zero";
}

/** Лента истории раундов: месяц, сводка, событие, изменения страны и своего министерства, рейтинг. */
export function HistoryTimeline({
  entries,
  ownMinisterId,
  topN = 3,
}: HistoryTimelineProps) {
  if (entries.length === 0) {
    return <p className="dash__empty">Ещё не было раундов.</p>;
  }

  // Свежие месяцы сверху.
  const ordered = [...entries].sort((a, b) => b.roundNumber - a.roundNumber);

  return (
    <div className="tl">
      {ordered.map((e) => {
        const own = e.ownMinistryChange as OwnChange | undefined;
        const countryDeltas = Object.entries(e.countryChanges).filter(
          ([, v]) => typeof v === "number",
        ) as Array<[CountryMetricKey, number]>;
        const top = e.ratingSnapshot.slice(0, topN);

        return (
          <div className="tl__item" key={e.roundNumber}>
            <div className="tl__rail">
              <span className="tl__dot" aria-hidden="true" />
              <span className="tl__mo">
                Месяц {String(e.roundNumber).padStart(2, "0")}
              </span>
            </div>

            <div className="tl__body">
              <p className="tl__summary">{e.monthSummary}</p>

              {e.externalEvent && (
                <div className="tl__event">
                  <span className="tl__event-lab">Событие</span>
                  <span className="tl__event-txt">«{e.externalEvent}»</span>
                </div>
              )}

              {countryDeltas.length > 0 && (
                <div className="tl__deltas" aria-label="Изменения страны">
                  {countryDeltas.map(([key, v]) => (
                    <span className={`tl__delta ${deltaTone(v)}`} key={key}>
                      {COUNTRY_METRIC_LABELS[key]} {signed(v)}
                    </span>
                  ))}
                </div>
              )}

              {own && (own.summary || typeof own.reputation === "number") && (
                <div className="tl__own">
                  <span className="tl__own-lab">Ваше министерство</span>
                  {own.summary && <span className="tl__own-txt">{own.summary}</span>}
                  {typeof own.reputation === "number" && own.reputation !== 0 && (
                    <span className={`tl__delta ${deltaTone(own.reputation)}`}>
                      Репутация {signed(own.reputation)}
                    </span>
                  )}
                </div>
              )}

              {top.length > 0 && (
                <div className="tl__rating" aria-label="Рейтинг на конец месяца">
                  {top.map((r, i) => (
                    <span
                      className={
                        r.ministerId === ownMinisterId
                          ? "tl__rank tl__rank--me"
                          : "tl__rank"
                      }
                      key={r.ministerId}
                    >
                      <b>{i + 1}</b> {r.name}
                      <i>{signed(r.capital)}</i>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
