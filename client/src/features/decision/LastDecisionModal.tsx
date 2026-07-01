import type { Decision, LastRoundDecisionEntry } from "@moc/shared";
import "./last-decision-modal.css";

const FIELDS: Array<{ key: keyof Decision; label: string }> = [
  { key: "mainProblem", label: "Главная проблема" },
  { key: "action", label: "Что делали" },
  { key: "style", label: "Стиль" },
  { key: "successCriteria", label: "Критерий успеха" },
  { key: "risk", label: "Какой риск" },
  { key: "publicExplanation", label: "Объяснение обществу" },
];

interface LastDecisionModalProps {
  entry: LastRoundDecisionEntry;
  roundNumber: number | null;
  onClose: () => void;
}

/** Модалка «ход команды за прошлый раунд»: 6 полей решения или пояснение. */
export function LastDecisionModal({ entry, roundNumber, onClose }: LastDecisionModalProps) {
  return (
    <div className="ldm" role="dialog" aria-label={entry.ministryName} onClick={onClose}>
      <div className="ldm__card" onClick={(e) => e.stopPropagation()}>
        <div className="ldm__head">
          <div>
            <div className="ldm__lab">
              Ход за прошлый раунд{roundNumber ? ` · месяц ${String(roundNumber).padStart(2, "0")}` : ""}
            </div>
            <div className="ldm__name">
              {entry.ministryName}
              {entry.isBot && <span className="ldm__tag">бот</span>}
            </div>
          </div>
          <button className="ldm__x" onClick={onClose} aria-label="Закрыть">
            ✕
          </button>
        </div>

        {entry.decision ? (
          <dl className="ldm__fields">
            {FIELDS.map((f) => (
              <div className="ldm__f" key={f.key}>
                <dt>{f.label}</dt>
                <dd className={f.key === "style" ? "ldm__style" : undefined}>
                  {entry.decision![f.key]}
                </dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="ldm__empty">
            Команда не сдавала решение в прошлом раунде (технический ход —
            «министерство не предприняло активных действий»).
          </p>
        )}
      </div>
    </div>
  );
}
