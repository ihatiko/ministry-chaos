import { Suspense, lazy, useCallback, useEffect, useState } from "react";
import type { AdminRoundView, GameStateDTO } from "@moc/shared";
import { COUNTRY_METRIC_KEYS } from "@moc/shared";
import { api, ApiError } from "../../shared/api/client.js";
import {
  COUNTRY_METRIC_LABELS,
  moodTone,
  resolveMood,
} from "../../shared/country-status.js";
import { Card, Leaderboard, MetricBar, StatPill } from "../../shared/ui/index.js";
import { RoundSubmissions } from "./RoundSubmissions.js";
import { LogsPanel } from "./LogsPanel.js";
import { ConfirmModal } from "./ConfirmModal.js";

// Воксель-город грузится лениво (WebGL не нужен на первом кадре, не мешает тестам).
const VoxelCity = lazy(() => import("../city/VoxelCity.js"));

interface HostConsoleProps {
  game: GameStateDTO;
  /** Перезагрузить состояние игры у родителя (после обработки/сброса). */
  onReload: () => void | Promise<void>;
}

interface ProcessResult {
  round: number;
  monthSummary: string;
}

/** Пульт ведущего в фазе in_progress: город, лидерборд, ходы, обработка, сброс, логи. */
export function HostConsole({ game, onReload }: HostConsoleProps) {
  const [round, setRound] = useState<AdminRoundView | null>(null);
  const [roundLoading, setRoundLoading] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [result, setResult] = useState<ProcessResult | null>(null);
  const [processError, setProcessError] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [finalizeSoon, setFinalizeSoon] = useState(false);

  const loadRound = useCallback(async () => {
    setRoundLoading(true);
    try {
      setRound(await api<AdminRoundView>("/admin/round"));
    } catch {
      // Ходы — не критичны для пульта; молча оставляем прежнее состояние.
    } finally {
      setRoundLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRound();
  }, [loadRound]);

  async function handleProcess() {
    setProcessing(true);
    setProcessError(null);
    setResult(null);
    try {
      const res = await api<{ ok: boolean; round: number; monthSummary: string }>(
        "/admin/process-round",
        { method: "POST" },
      );
      setResult({ round: res.round, monthSummary: res.monthSummary });
      await Promise.all([onReload(), loadRound()]);
    } catch (err) {
      // 422 (невалидный ответ модели) и 502 (сеть/ключ/парс) — оба retriable.
      // Состояние игры цело, даём повторить.
      setProcessError(
        err instanceof ApiError ? err.message : "Не удалось обработать раунд.",
      );
    } finally {
      setProcessing(false);
    }
  }

  async function handleReset() {
    setResetting(true);
    try {
      await api("/admin/reset", { method: "POST" });
      setConfirmReset(false);
      await onReload();
    } catch (err) {
      setProcessError(
        err instanceof ApiError ? err.message : "Не удалось сбросить игру.",
      );
      setConfirmReset(false);
    } finally {
      setResetting(false);
    }
  }

  const roundNumber = game.round.number;
  const roundStatus = game.round.status;
  const monthLabel =
    game.gameStatus === "setup" || roundStatus === "setup"
      ? "Сетап"
      : `Месяц ${String(roundNumber).padStart(2, "0")} / 12`;
  const tone = moodTone(resolveMood(game.country.status));
  // Финализация доступна только после обработки 12-го раунда (этап 6 — заглушка).
  const canFinalize = roundNumber >= 12 && roundStatus === "processed";
  // Обработка недоступна, пока раунд уже обработан и нового нет (финал партии).
  const processDisabled = processing || roundStatus === "processed";
  const botMinistryIds = new Set(
    game.ministries.filter((m) => m.isBot).map((m) => m.id),
  );

  return (
    <div className="host__wrap">
      {/* HERO: воксель-город + наложение */}
      <div className="host__hero">
        <div className="host__city">
          <Suspense
            fallback={<div className="host__city-skeleton">сборка города…</div>}
          >
            <VoxelCity
              countryStatus={game.country.status}
              ministries={game.ministries}
            />
          </Suspense>
        </div>
        <div className="host__hero-grad" />

        <div className="host__hero-top">
          <div className="host__country">
            <h1>{game.country.name}</h1>
            <p>{game.country.summary}</p>
          </div>
          {game.country.events.length > 0 && (
            <div className="host__event">
              <div className="host__event-lab">Событие месяца</div>
              <div className="host__event-txt">
                «{game.country.events[game.country.events.length - 1]}»
              </div>
            </div>
          )}
        </div>

        <div className="host__metrics" aria-label="Показатели страны">
          {COUNTRY_METRIC_KEYS.map((key) => (
            <div className="host__metric" key={key}>
              <MetricBar
                label={COUNTRY_METRIC_LABELS[key]}
                value={game.country.metrics[key]}
              />
            </div>
          ))}
        </div>
      </div>

      <div className="host__grid">
        <div className="host__col">
          <Card title="Управление раундом">
            <div className="control__meta">
              <StatPill tone={tone.tone}>{tone.label}</StatPill>
              <span className="host__hint">
                {monthLabel} ·{" "}
                {roundStatus === "processed"
                  ? "раунд обработан"
                  : roundStatus === "ready"
                    ? "готов к обработке"
                    : roundStatus === "processing"
                      ? "обрабатывается"
                      : "идёт сбор ходов"}
              </span>
            </div>

            <div className="control__actions">
              <button
                type="button"
                className="btn btn--primary"
                onClick={() => void handleProcess()}
                disabled={processDisabled}
              >
                {processing ? "Обрабатываю…" : "Обработать раунд"}
              </button>
              <button
                type="button"
                className="btn btn--danger"
                onClick={() => setConfirmReset(true)}
                disabled={processing || resetting}
              >
                Сбросить игру
              </button>
            </div>

            {result && (
              <div className="control__result" role="status">
                <h4>Месяц {String(result.round).padStart(2, "0")} обработан</h4>
                <p>{result.monthSummary}</p>
              </div>
            )}

            {processError && (
              <div className="control__error" role="alert">
                <h4>Обработка не удалась</h4>
                <p>{processError}</p>
                <button
                  type="button"
                  className="btn btn--ghost"
                  onClick={() => void handleProcess()}
                  disabled={processing}
                >
                  {processing ? "Обрабатываю…" : "Повторить"}
                </button>
              </div>
            )}

            {canFinalize && (
              <div className="control__finalize">
                <button
                  type="button"
                  className="btn btn--primary"
                  onClick={() => setFinalizeSoon(true)}
                >
                  Финализировать игру
                </button>
                {finalizeSoon && (
                  <span className="control__soon">
                    Финал и определение премьер-министра — скоро (этап 6).
                  </span>
                )}
              </div>
            )}
          </Card>

          <RoundSubmissions view={round} loading={roundLoading} />
        </div>

        <div className="host__col">
          <Card title="Гонка за пост" sub="политкапитал">
            <Leaderboard
              entries={game.leaderboard}
              ownMinisterId={null}
              botMinistryIds={botMinistryIds}
            />
          </Card>

          <LogsPanel />
        </div>
      </div>

      {confirmReset && (
        <ConfirmModal
          title="Сбросить игру?"
          message="Состояние страны, министерств и политкапитал вернутся к стартовым (config/seed.json), раунды очистятся, игра вернётся к настройке. Логи модели сохранятся. Действие необратимо."
          confirmLabel="Сбросить"
          busy={resetting}
          onConfirm={() => void handleReset()}
          onCancel={() => setConfirmReset(false)}
        />
      )}
    </div>
  );
}
