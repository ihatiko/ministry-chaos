import { useEffect, useState } from "react";
import type { LlmLogView } from "@moc/shared";
import { api, ApiError } from "../../shared/api/client.js";

function timeLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  const ss = String(d.getSeconds()).padStart(2, "0");
  return `${hh}:${mm}:${ss}`;
}

/** Список логов модели: загружается при монтировании (открытии вкладки),
 *  по клику раскрывает сырой запрос/ответ конкретного обращения. */
export function LogsList() {
  const [logs, setLogs] = useState<LlmLogView[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Set<number>>(new Set());

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(null);
    api<{ logs: LlmLogView[] }>("/admin/logs?limit=50")
      .then((res) => {
        if (alive) setLogs(res.logs);
      })
      .catch((err) => {
        if (alive) {
          setError(err instanceof ApiError ? err.message : "Не удалось загрузить логи.");
        }
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  function toggleRow(id: number) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  if (loading && !logs) return <p className="host__hint">Загружаем логи…</p>;
  if (error) return <p className="control__error">{error}</p>;
  if (logs && logs.length === 0) {
    return <p className="logs__empty">Обращений к модели пока не было.</p>;
  }

  return (
    <div className="logs__list">
      {logs?.map((log) => {
        const isOpen = expanded.has(log.id);
        return (
          <div className="logs__row" key={log.id}>
            <button
              type="button"
              className="logs__head"
              aria-expanded={isOpen}
              onClick={() => toggleRow(log.id)}
            >
              {log.error && <span className="logs__err-dot" aria-label="ошибка" />}
              <span className="logs__type">{log.type}</span>
              {log.roundNumber !== null && (
                <span className="logs__round">раунд {log.roundNumber}</span>
              )}
              <span className="logs__time">{timeLabel(log.createdAt)}</span>
            </button>
            {isOpen && (
              <div className="logs__raw">
                {log.error && (
                  <div>
                    <h5>Ошибка</h5>
                    <pre className="logs__pre logs__pre--err">{log.error}</pre>
                  </div>
                )}
                {log.input && (
                  <div>
                    <h5>Входные данные</h5>
                    <pre className="logs__pre">{log.input}</pre>
                  </div>
                )}
                <div>
                  <h5>Итоговый промпт</h5>
                  <pre className="logs__pre">{log.finalPrompt ?? log.input ?? "—"}</pre>
                </div>
                <div>
                  <h5>Ответ модели (сырой)</h5>
                  <pre className="logs__pre">{log.rawResponse ?? "—"}</pre>
                </div>
                {log.parsedResponse && (
                  <div>
                    <h5>Распарсенный ответ</h5>
                    <pre className="logs__pre">{log.parsedResponse}</pre>
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
