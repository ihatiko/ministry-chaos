import { Suspense, lazy, useCallback, useEffect, useState } from "react";
import type { FinalReport, GameStateDTO } from "@moc/shared";
import { api, ApiError } from "../../shared/api/client.js";
import { FinalReportView } from "./FinalReportView.js";
import "./final.css";

// Воксель-город грузится лениво (WebGL не нужен на первом кадре, не мешает тестам).
const VoxelCity = lazy(() => import("../city/VoxelCity.js"));

/**
 * Баннер «Игра завершена» + финальный отчёт. Сам тянет GET /api/final.
 * Родитель монтирует панель только когда gameStatus === 'finalized'.
 */
export function FinalReportPanel({ game }: { game: GameStateDTO }) {
  const [report, setReport] = useState<FinalReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api<{ report: FinalReport }>("/final");
      setReport(data.report);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Не удалось загрузить финальный отчёт",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const botMinistryIds = new Set(
    game.ministries.filter((m) => m.isBot).map((m) => m.id),
  );

  return (
    <section className="final__panel" aria-label="Финал игры">
      <div className="final__flag">
        <span className="final__flag-dot" aria-hidden="true" />
        Игра завершена
      </div>

      {loading && !report && (
        <div className="final__loading">Собираем итоги года…</div>
      )}

      {error && !report && (
        <div className="final__error" role="alert">
          <p>{error}</p>
          <button
            type="button"
            className="btn btn--ghost"
            onClick={() => void load()}
            disabled={loading}
          >
            Повторить
          </button>
        </div>
      )}

      {report && (
        <FinalReportView
          report={report}
          ministries={game.ministries}
          leaderboard={game.leaderboard}
          countryName={game.country.name}
          botMinistryIds={botMinistryIds}
          cityVisual={
            <Suspense
              fallback={<div className="final__city-skeleton">сборка города…</div>}
            >
              <VoxelCity
                countryStatus={game.country.status}
                ministries={game.ministries}
              />
            </Suspense>
          }
        />
      )}
    </section>
  );
}
