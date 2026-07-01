import { useState } from "react";
import type { AdminRoundView, Decision } from "@moc/shared";
import { Card } from "../../shared/ui/index.js";

interface RoundSubmissionsProps {
  view: AdminRoundView | null;
  loading: boolean;
}

const DECISION_FIELDS: Array<{ key: keyof Decision; label: string }> = [
  { key: "mainProblem", label: "Главная проблема" },
  { key: "action", label: "Что делаем" },
  { key: "style", label: "Стиль" },
  { key: "successCriteria", label: "Критерий успеха" },
  { key: "risk", label: "Какой риск" },
  { key: "publicExplanation", label: "Объяснение обществу" },
];

/** «Ходы раунда»: 8 министерств, кто сдал решение; раскрытие 6 полей по клику. */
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

  // Готовность раунда считается по ЖИВЫМ министрам (§6.2): боты не сдают через UI,
  // их ход генерирует игровой мастер при обработке. Поэтому в счётчике — живые,
  // а боты выносятся отдельной пометкой, чтобы ведущий не думал, что они «застряли».
  const subs = view?.submissions ?? [];
  const liveTotal = subs.filter((s) => !s.isBot).length;
  const liveSubmitted = subs.filter((s) => !s.isBot && s.submitted).length;
  const botCount = subs.filter((s) => s.isBot).length;
  const headSub = view
    ? `${liveSubmitted}/${liveTotal} живых сдали` +
      (botCount ? ` · боты (${botCount}) — ход ГМ` : "")
    : "—";

  return (
    <Card title="Ходы раунда" sub={headSub}>
      {loading && !view ? (
        <p className="host__hint">Загружаем ходы…</p>
      ) : (
        <div className="subs">
          {view?.submissions.map((s) => {
            const expandable = s.decision !== null;
            const isOpen = open.has(s.ministryId);
            // Бот, ещё не сходивший в этом раунде: не «провал», а «ход сгенерирует ГМ».
            const botPending = s.isBot && !s.submitted;
            const markClass = s.submitted
              ? "subs__mark--yes"
              : botPending
                ? "subs__mark--bot"
                : "subs__mark--no";
            const statusText = s.submitted
              ? "сдал"
              : botPending
                ? "ход с ГМ"
                : "не сдал";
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
                    className={"subs__mark " + markClass}
                    aria-hidden="true"
                  >
                    {s.submitted ? "✓" : botPending ? "⚙" : "—"}
                  </span>
                  <span className="subs__name">
                    {s.ministryName}
                    {s.isBot && <span className="subs__tag"> бот</span>}
                  </span>
                  <span
                    className="subs__status"
                    title={
                      botPending
                        ? "Ход бота сгенерирует игровой мастер при обработке раунда"
                        : undefined
                    }
                  >
                    {statusText}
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
                          {s.decision![f.key]}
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
