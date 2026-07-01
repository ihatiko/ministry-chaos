import { Suspense, lazy, useCallback, useEffect, useState } from "react";
import type { AdminRoundView, FinalReport, GameStateDTO, HistoryEntry } from "@moc/shared";
import { COUNTRY_METRIC_KEYS } from "@moc/shared";
import { api, ApiError } from "../../shared/api/client.js";
import {
  COUNTRY_METRIC_LABELS,
  moodTone,
  resolveMood,
} from "../../shared/country-status.js";
import { Card, Leaderboard, MetricBar, StatPill } from "../../shared/ui/index.js";
import { HistoryTimeline } from "../history/HistoryTimeline.js";
import { FinalReportPanel } from "../final/FinalReportPanel.js";
import { RoundSubmissions } from "./RoundSubmissions.js";
import { LogsPanel } from "./LogsPanel.js";
import { ConfirmModal } from "./ConfirmModal.js";
import { RoundTransition } from "../round-transition/RoundTransition.js";
import { useRoundTransition } from "../round-transition/useRoundTransition.js";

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
  const [finalizing, setFinalizing] = useState(false);
  const [finalizeError, setFinalizeError] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const { shownRound, dismiss } = useRoundTransition(
    game.round.number,
    game.gameStatus,
  );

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

  const loadHistory = useCallback(async () => {
    try {
      setHistory(await api<HistoryEntry[]>("/history"));
    } catch {
      // История — не критична для пульта; молча оставляем прежнее состояние.
    }
  }, []);

  useEffect(() => {
    void loadRound();
    void loadHistory();
  }, [loadRound, loadHistory]);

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

  async function handleFinalize() {
    setFinalizing(true);
    setFinalizeError(null);
    try {
      await api<{ report: FinalReport }>("/admin/finalize", { method: "POST" });
      // Успех: игра переходит в finalized — перезагружаем, чтобы показать отчёт.
      await onReload();
    } catch (err) {
      // 409 (раунд не готов), 422 (невалидный ответ модели), 502 (сеть/ключ) — даём повторить.
      setFinalizeError(
        err instanceof ApiError ? err.message : "Не удалось финализировать игру.",
      );
    } finally {
      setFinalizing(false);
    }
  }

  const roundNumber = game.round.number;
  const roundStatus = game.round.status;
  const monthLabel =
    game.gameStatus === "setup" || roundStatus === "setup"
      ? "Сетап"
      : `Месяц ${String(roundNumber).padStart(2, "0")} / 12`;
  const tone = moodTone(resolveMood(game.country.status));
  // Финализация доступна только после обработки 12-го раунда и пока игра идёт.
  const canFinalize =
    roundNumber >= 12 &&
    roundStatus === "processed" &&
    game.gameStatus === "in_progress";
  // Обработка недоступна, пока раунд уже обработан и нового нет (финал партии).
  const processDisabled = processing || roundStatus === "processed";
  const botMinistryIds = new Set(
    game.ministries.filter((m) => m.isBot).map((m) => m.id),
  );

  return (
    <div className="host__wrap">
      {shownRound !== null && (
        <RoundTransition round={shownRound} onDone={dismiss} />
      )}
      {game.gameStatus === "finalized" && <FinalReportPanel game={game} />}

      {/* HERO: воксель-город + наложение */}
      <div className="host__hero">
        <div className="host__city">
          {/* В финале город живёт только в FinalReportPanel — здесь его не монтируем,
              чтобы не плодить второй WebGL-контекст (перф). */}
          {game.gameStatus !== "finalized" && (
            <Suspense
              fallback={<div className="host__city-skeleton">сборка города…</div>}
            >
              <VoxelCity
                countryStatus={game.country.status}
                ministries={game.ministries}
              />
            </Suspense>
          )}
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
              <StatPill tone={tone.tone}>{game.country.status}</StatPill>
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
                  onClick={() => void handleFinalize()}
                  disabled={finalizing}
                >
                  {finalizing ? "Подводим итоги…" : "Финализировать игру"}
                </button>
                <span className="control__finalize-hint">
                  Игровой мастер определит премьер-министра и разберёт год — это
                  может занять минуту.
                </span>
              </div>
            )}

            {finalizeError && (
              <div className="control__error" role="alert">
                <h4>Финализация не удалась</h4>
                <p>{finalizeError}</p>
                <button
                  type="button"
                  className="btn btn--ghost"
                  onClick={() => void handleFinalize()}
                  disabled={finalizing}
                >
                  {finalizing ? "Подводим итоги…" : "Повторить"}
                </button>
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

          <Card title="История года">
            <HistoryTimeline entries={history} />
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
