import { useCallback, useEffect, useState } from "react";
import type { PromptView } from "@moc/shared";
import { api, ApiError } from "../../shared/api/client.js";
import "./prompts-editor.css";

// Понятные подписи файлов промптов для ведущего.
const LABELS: Record<string, string> = {
  "game-master.system.md": "Системный промпт (характер и правила ГМ)",
  "process-round.user.md": "Обработка раунда",
  "round-result.schema.md": "Схема ответа раунда ⚠",
  "bot-decision.user.md": "Ход бота",
  "final-summary.user.md": "Финальный отчёт",
  "final-report.schema.md": "Схема финального отчёта ⚠",
};

export function PromptsEditor({ onClose }: { onClose: () => void }) {
  const [prompts, setPrompts] = useState<PromptView[] | null>(null);
  const [active, setActive] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await api<{ prompts: PromptView[] }>("/admin/prompts");
      setPrompts(res.prompts);
      setActive((prev) => prev ?? res.prompts[0]?.name ?? null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Не удалось загрузить промпты.");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const current = prompts?.find((p) => p.name === active) ?? null;

  // При смене активного промпта подставляем его текст в редактор.
  useEffect(() => {
    if (current) setDraft(current.content);
    setSavedAt(null);
  }, [active, current?.content]);

  async function save() {
    if (!active || draft.trim().length === 0) return;
    setBusy(true);
    setError(null);
    try {
      await api<PromptView>(`/admin/prompts/${active}`, {
        method: "PUT",
        body: JSON.stringify({ content: draft }),
      });
      setSavedAt(Date.now());
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Не удалось сохранить.");
    } finally {
      setBusy(false);
    }
  }

  async function reset() {
    if (!active) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api<PromptView>(`/admin/prompts/${active}/reset`, {
        method: "POST",
      });
      setDraft(res.content);
      setSavedAt(Date.now());
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Не удалось сбросить.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="pe" role="dialog" aria-label="Промпты игрового мастера">
      <div className="pe__card">
        <div className="pe__head">
          <h2>Промпты игрового мастера</h2>
          <button className="pe__x" onClick={onClose} aria-label="Закрыть">
            ✕
          </button>
        </div>

        {!prompts ? (
          <p className="pe__hint">Загружаем промпты…</p>
        ) : (
          <div className="pe__body">
            <div className="pe__list" role="tablist">
              {prompts.map((p) => (
                <button
                  key={p.name}
                  type="button"
                  role="tab"
                  aria-selected={p.name === active}
                  className={"pe__item" + (p.name === active ? " pe__item--on" : "")}
                  onClick={() => setActive(p.name)}
                >
                  <span className="pe__item-lab">{LABELS[p.name] ?? p.name}</span>
                  {p.isCustom && <span className="pe__badge">кастом</span>}
                </button>
              ))}
            </div>

            <div className="pe__edit">
              <textarea
                className="pe__ta"
                value={draft}
                spellCheck={false}
                onChange={(e) => {
                  setDraft(e.target.value);
                  setSavedAt(null);
                }}
              />
              <div className="pe__actions">
                <button
                  type="button"
                  className="btn btn--primary"
                  onClick={() => void save()}
                  disabled={busy || draft.trim().length === 0}
                >
                  {busy ? "Сохраняем…" : "Сохранить"}
                </button>
                <button
                  type="button"
                  className="btn btn--ghost"
                  onClick={() => void reset()}
                  disabled={busy || !current?.isCustom}
                >
                  Сбросить к исходному
                </button>
                {savedAt && !busy && <span className="pe__ok">Сохранено</span>}
                {error && <span className="pe__err">{error}</span>}
              </div>
              <p className="pe__note">
                Изменения применяются со следующей обработки раунда. Файлы со схемой
                (⚠) влияют на разбор ответа модели — правьте осторожно.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
