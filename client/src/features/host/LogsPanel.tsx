import { useCallback, useState } from "react";
import type { LlmLogView } from "@moc/shared";
import { api, ApiError } from "../../shared/api/client.js";
import { Card } from "../../shared/ui/index.js";

function timeLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  const ss = String(d.getSeconds()).padStart(2, "0");
  return `${hh}:${mm}:${ss}`;
}

/** Сворачиваемая панель логов модели: список обращений, по клику — сырой запрос/ответ. */
export function LogsPanel() {
  const [open, setOpen] = useState(false);
  const [logs, setLogs] = useState<LlmLogView[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Set<number>>(new Set());

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api<{ logs: LlmLogView[] }>("/admin/logs?limit=50");
      setLogs(res.logs);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Не удалось загрузить логи.");
    } finally {
      setLoading(false);
    }
  }, []);

  function handleToggle() {
    const next = !open;
    setOpen(next);
    if (next && logs === null && !loading) void load();
  }

  function toggleRow(id: number) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <Card
      title={
        <button
          type="button"
          className="logs__toggle"
          aria-expanded={open}
          onClick={handleToggle}
        >
          <span className={"logs__chev" + (open ? " logs__chev--open" : "")}>▸</span>
          Логи модели
        </button>
      }
      sub={logs ? `${logs.length} записей` : undefined}
    >
      {open && (
        <>
          {loading && <p className="host__hint">Загружаем логи…</p>}
          {error && <p className="control__error">{error}</p>}
          {logs && logs.length === 0 && (
            <p className="logs__empty">Обращений к модели пока не было.</p>
          )}
          {logs && logs.length > 0 && (
            <div className="logs__list">
              {logs.map((log) => {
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
                          <pre className="logs__pre">
                            {log.finalPrompt ?? log.input ?? "—"}
                          </pre>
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
          )}
        </>
      )}
    </Card>
  );
}
