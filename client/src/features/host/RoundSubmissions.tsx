import { useState } from "react";
import type { AdminRoundView } from "@moc/shared";
import { Card } from "../../shared/ui/index.js";

interface RoundSubmissionsProps {
  view: AdminRoundView | null;
  loading: boolean;
}

const DECISION_FIELDS: Array<{ key: keyof DecisionShape; label: string }> = [
  { key: "mainProblem", label: "Главная проблема" },
  { key: "action", label: "Что делаем" },
  { key: "style", label: "Стиль" },
  { key: "successCriteria", label: "Критерий успеха" },
  { key: "risk", label: "Какой риск" },
  { key: "publicExplanation", label: "Объяснение обществу" },
];

interface DecisionShape {
  mainProblem: string;
  action: string;
  style: string;
  successCriteria: string;
  risk: string;
  publicExplanation: string;
}

/** «Ходы раунда»: 12 министерств, кто сдал решение; раскрытие 6 полей по клику. */
export function RoundSubmissions({ view, loading }: RoundSubmissionsProps) {
  const [open, setOpen] = useState<Set<string>>(new Set());

  function toggle(id: string) {
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const submitted = view?.submissions.filter((s) => s.submitted).length ?? 0;
  const total = view?.submissions.length ?? 0;

  return (
    <Card title="Ходы раунда" sub={view ? `${submitted} из ${total} сдали` : "—"}>
      {loading && !view ? (
        <p className="host__hint">Загружаем ходы…</p>
      ) : (
        <div className="subs">
          {view?.submissions.map((s) => {
            const expandable = s.decision !== null;
            const isOpen = open.has(s.ministryId);
            return (
              <div className="subs__row" key={s.ministryId}>
                <button
                  type="button"
                  className="subs__head"
                  disabled={!expandable}
                  aria-expanded={expandable ? isOpen : undefined}
                  onClick={() => expandable && toggle(s.ministryId)}
                >
                  <span
                    className={
                      "subs__mark " +
                      (s.submitted ? "subs__mark--yes" : "subs__mark--no")
                    }
                    aria-hidden="true"
                  >
                    {s.submitted ? "✓" : "—"}
                  </span>
                  <span className="subs__name">
                    {s.ministryName}
                    {s.isBot && <span className="subs__tag"> бот</span>}
                  </span>
                  <span className="subs__status">
                    {s.submitted ? "сдал" : "не сдал"}
                  </span>
                  {expandable && (
                    <span className="subs__chev">{isOpen ? "▾" : "▸"}</span>
                  )}
                </button>
                {expandable && isOpen && s.decision && (
                  <dl className="subs__detail">
                    {DECISION_FIELDS.map((f) => (
                      <div className="subs__f" key={f.key}>
                        <dt>{f.label}</dt>
                        <dd className={f.key === "style" ? "is-style" : undefined}>
                          {(s.decision as unknown as DecisionShape)[f.key]}
                        </dd>
                      </div>
                    ))}
                  </dl>
                )}
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}
