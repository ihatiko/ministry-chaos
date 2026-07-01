import { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { GameStateDTO, HistoryEntry, MinistryDetail } from "@moc/shared";
import { COUNTRY_METRIC_KEYS } from "@moc/shared";
import { useAuth } from "../features/auth/auth-context.js";
import { api, ApiError } from "../shared/api/client.js";
import {
  COUNTRY_METRIC_LABELS,
  moodTone,
  resolveMood,
} from "../shared/country-status.js";
import { Card, Leaderboard, MetricBar, Pill, StatPill } from "../shared/ui/index.js";
import { DecisionForm } from "../features/decision/DecisionForm.js";
import { HistoryTimeline } from "../features/history/HistoryTimeline.js";
import { FinalReportPanel } from "../features/final/FinalReportPanel.js";
import { RoundTransition } from "../features/round-transition/RoundTransition.js";
import { useRoundTransition } from "../features/round-transition/useRoundTransition.js";
import "./MinisterPage.css";

// Воксель-город грузится лениво: WebGL не нужен на первом кадре и не мешает тестам.
const VoxelCity = lazy(() => import("../features/city/VoxelCity.js"));

/** Русские подписи внутренних метрик министерств (ключи сида — английские). */
const METRIC_LABELS_RU: Record<string, string> = {
  service_quality: "Качество услуг",
  adoption: "Проникновение",
  access: "Доступность",
  capacity: "Мощность",
  quality: "Качество",
  coverage: "Охват",
  growth: "Рост",
  business_climate: "Бизнес-климат",
  order: "Порядок",
  trust_in_police: "Доверие к полиции",
  roads: "Дороги",
  utilities: "ЖКХ",
  relations: "Отношения",
  trade: "Торговля",
  environment: "Среда",
  resources: "Ресурсы",
  revenue: "Доходы",
  stability: "Стабильность",
  rule_of_law: "Право",
  courts: "Суды",
  engagement: "Вовлечённость",
  heritage: "Наследие",
  output: "Производство",
  food_security: "Продбезопасность",
  generation: "Генерация",
  grid_reliability: "Надёжность сети",
  mobility: "Мобильность",
  road_safety: "Безопасность движения",
  employment: "Занятость",
  welfare: "Соцподдержка",
  research: "Исследования",
  innovation: "Инновации",
  industrial_output: "Выпуск",
  modernization: "Модернизация",
  readiness: "Боеготовность",
  morale: "Боевой дух",
};

function humanize(key: string): string {
  const ru = METRIC_LABELS_RU[key];
  if (ru) return ru;
  const s = key.replace(/_/g, " ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function monthLabel(game: GameStateDTO): string {
  if (game.gameStatus === "setup" || game.round.status === "setup") {
    return "Сетап";
  }
  const nn = String(game.round.number).padStart(2, "0");
  return `Месяц ${nn} / 12`;
}

export function MinisterPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [game, setGame] = useState<GameStateDTO | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const ownCardRef = useRef<HTMLDivElement>(null);
  const { shownRound, dismiss } = useRoundTransition(
    game?.round.number ?? 0,
    game?.gameStatus ?? "setup",
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [g, h] = await Promise.all([
        api<GameStateDTO>("/game"),
        api<HistoryEntry[]>("/history"),
      ]);
      setGame(g);
      setHistory(h);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Не удалось загрузить состояние игры",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function handleLogout() {
    logout();
    navigate("/login", { replace: true });
  }

  function focusOwn() {
    ownCardRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  const avatar = (user?.name ?? "?").trim().charAt(0).toUpperCase();

  return (
    <div className="dash">
      {shownRound !== null && (
        <RoundTransition round={shownRound} onDone={dismiss} />
      )}
      <header className="dash__bar">
        <div className="dash__wrap dash__bar-in">
          <span className="dash__word">
            Министерство <b>хаоса</b>
          </span>
          <span className="dash__spacer" />
          {game && (
            <>
              <span className="dash__round-chip">
                <Pill>{monthLabel(game)}</Pill>
              </span>
              <CountryStatusPill status={game.country.status} />
            </>
          )}
          <button
            className="dash__refresh"
            onClick={() => void load()}
            disabled={loading}
          >
            Обновить
          </button>
          <span className="dash__who">
            <span className="dash__av">{avatar}</span>
            {user?.name}
            <button className="dash__out" onClick={handleLogout}>
              выйти
            </button>
          </span>
        </div>
      </header>

      {loading && !game && (
        <div className="dash__state">Загружаем состояние страны…</div>
      )}

      {error && !game && (
        <div className="dash__state">
          <h2>Что-то пошло не так</h2>
          <p>{error}</p>
          <button className="dash__retry" onClick={() => void load()}>
            Повторить
          </button>
        </div>
      )}

      {game && (
        <div className="dash__wrap">
          {game.gameStatus === "finalized" && <FinalReportPanel game={game} />}

          {/* HERO: воксель-город + наложение */}
          <div className="dash__hero">
            <div className="dash__city">
              {/* В финале город живёт только в FinalReportPanel — здесь его не монтируем,
                  чтобы не плодить второй WebGL-контекст (перф). */}
              {game.gameStatus !== "finalized" && (
                <Suspense
                  fallback={
                    <div className="dash__city-skeleton">сборка города…</div>
                  }
                >
                  <VoxelCity
                    countryStatus={game.country.status}
                    ministries={game.ministries}
                    ownMinistryId={game.ownMinistry?.id ?? null}
                    onFocusOwn={focusOwn}
                  />
                </Suspense>
              )}
            </div>
            <div className="dash__hero-grad" />

            <div className="dash__hero-top">
              <div className="dash__country">
                <h1>{game.country.name}</h1>
                <p>{game.country.summary}</p>
              </div>
              {game.country.events.length > 0 && (
                <div className="dash__event">
                  <div className="dash__event-lab">Событие месяца</div>
                  <div className="dash__event-txt">
                    «{game.country.events[game.country.events.length - 1]}»
                  </div>
                </div>
              )}
            </div>

            <div className="dash__metrics" aria-label="Показатели страны">
              {COUNTRY_METRIC_KEYS.map((key) => (
                <div className="dash__metric" key={key}>
                  <MetricBar
                    label={COUNTRY_METRIC_LABELS[key]}
                    value={game.country.metrics[key]}
                  />
                </div>
              ))}
            </div>
          </div>

          {/* MAIN GRID */}
          <div className="dash__grid">
            <div className="dash__col">
              {game.ownMinistry ? (
                <OwnMinistryCard
                  ministry={game.ownMinistry}
                  cardRef={ownCardRef}
                />
              ) : (
                <Card title="Ваше министерство">
                  <p className="dash__empty">
                    {user?.ministryId
                      ? "Ваше министерство не участвует в этой партии."
                      : "За вами не закреплено министерство."}
                  </p>
                </Card>
              )}

              <DecisionForm
                gameStatus={game.gameStatus}
                roundStatus={game.round.status}
              />
            </div>

            <div className="dash__col">
              <Card title="Гонка за пост" sub="политкапитал">
                <Leaderboard
                  entries={game.leaderboard}
                  ownMinisterId={user?.id ?? null}
                  botMinistryIds={
                    new Set(
                      game.ministries.filter((m) => m.isBot).map((m) => m.id),
                    )
                  }
                />
              </Card>

              <Card title="Проблемы страны">
                {game.country.problems.length > 0 ? (
                  <div className="dash__probs">
                    {game.country.problems.map((p) => (
                      <span className="dash__prob" key={p.id}>
                        <span className="ic">▲</span>
                        {p.text}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="dash__empty">Острых проблем пока нет.</p>
                )}
              </Card>

              <Card title="История года">
                <HistoryTimeline
                  entries={history}
                  ownMinisterId={user?.id ?? null}
                />
              </Card>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function CountryStatusPill({ status }: { status: string }) {
  // Цвет — по настроению (5 групп), но подпись — точный статус страны (6 уровней),
  // чтобы «управляемый кризис» и «системный кризис» не сливались в «кризис».
  const tone = moodTone(resolveMood(status));
  return <StatPill tone={tone.tone}>{status}</StatPill>;
}

function OwnMinistryCard({
  ministry,
  cardRef,
}: {
  ministry: MinistryDetail;
  cardRef: React.RefObject<HTMLDivElement>;
}) {
  const s = ministry.state;
  return (
    <div ref={cardRef}>
      <Card
        title={ministry.name}
        sub={`репутация ${s.reputation} · влияние ${s.influence} · видимость ${s.visibility}`}
      >
        <div className="dash__badges">
          {Object.entries(s.metrics).map(([k, v]) => (
            <span className="dash__badge" key={k}>
              {humanize(k)} <b>{v}</b>
            </span>
          ))}
          {s.strengths.map((str) => (
            <span className="dash__badge" key={str}>
              {str} <b>сильно</b>
            </span>
          ))}
        </div>
        <div className="dash__cols">
          <div>
            <h3>Проблемы</h3>
            {s.problems.length > 0 ? (
              s.problems.map((p) => (
                <div className="dash__li" key={p.id}>
                  <span className="ic">▲</span>
                  {p.text}
                </div>
              ))
            ) : (
              <p className="dash__empty">Нет острых проблем.</p>
            )}
          </div>
          <div>
            <h3>Сильные стороны</h3>
            {s.strengths.length > 0 ? (
              s.strengths.map((str) => (
                <div className="dash__li good" key={str}>
                  <span className="ic">◆</span>
                  {str}
                </div>
              ))
            ) : (
              <p className="dash__empty">—</p>
            )}
          </div>
        </div>
        {s.summary && <div className="dash__summary">«{s.summary}»</div>}
      </Card>
    </div>
  );
}
