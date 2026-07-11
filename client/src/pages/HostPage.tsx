import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { GameStateDTO } from "@moc/shared";
import { useAuth } from "../features/auth/auth-context.js";
import { api, ApiError } from "../shared/api/client.js";
import { LogoMark, Pill } from "../shared/ui/index.js";
import { SetupScreen } from "../features/host/SetupScreen.js";
import { HostConsole } from "../features/host/HostConsole.js";
import { usePolling } from "../shared/usePolling.js";
import "../features/host/host.css";

function monthLabel(game: GameStateDTO): string {
  if (game.gameStatus === "setup" || game.round.status === "setup") {
    return "Настройка";
  }
  return `Месяц ${String(game.round.number).padStart(2, "0")} / ${game.totalRounds}`;
}

export function HostPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [game, setGame] = useState<GameStateDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // Монотонный номер запроса — защита от гонки поллинга (устаревший ответ не затирает свежий).
  const reqSeq = useRef(0);

  const load = useCallback(async (silent = false) => {
    const seq = ++reqSeq.current;
    if (!silent) {
      setLoading(true);
      setError(null);
    }
    try {
      const g = await api<GameStateDTO>("/game");
      // Устаревший ответ (более свежий запрос уже в полёте) не затирает состояние.
      if (seq !== reqSeq.current) return;
      setGame(g);
      if (silent) setError(null);
    } catch (err) {
      if (seq !== reqSeq.current) return;
      if (!silent) {
        setError(
          err instanceof ApiError ? err.message : "Не удалось загрузить состояние игры",
        );
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // Реактивность без сокетов (§22): тихо опрашиваем состояние игры — ведущий видит
  // новый раунд и обновлённые показатели без «Обновить». В фазе НАСТРОЙКИ не
  // опрашиваем: серверное состояние там меняет только сам ведущий, а лишний
  // ре-рендер мешал бы редактированию формы настройки.
  usePolling(() => {
    if (game?.gameStatus === "setup") return;
    void load(true);
  }, 2000);

  function handleLogout() {
    logout();
    navigate("/login", { replace: true });
  }

  const avatar = (user?.name ?? "?").trim().charAt(0).toUpperCase();
  const isSetup = game?.gameStatus === "setup";

  return (
    <div className="host">
      <header className="host__bar">
        <div className="host__wrap host__bar-in">
          <span className="host__word">
            <LogoMark size={24} className="host__logo" />
            Министерство <b>хаоса</b>
          </span>
          <span className="host__role">пульт ведущего</span>
          <span className="host__spacer" />
          {game && (
            <span className="host__round-chip">
              <Pill>{monthLabel(game)}</Pill>
            </span>
          )}
          <span className="host__sep" aria-hidden="true" />
          <span className="host__who">
            <button
              className="host__refresh"
              onClick={() => void load()}
              disabled={loading}
              aria-label="Обновить"
              title="Обновить"
            >
              <svg
                className="host__refresh-ic"
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M21 12a9 9 0 1 1-2.64-6.36" />
                <path d="M21 3v6h-6" />
              </svg>
            </button>
            <span className="host__av">{avatar}</span>
            {user?.name}
            <button className="host__out" onClick={handleLogout}>
              выйти
            </button>
          </span>
        </div>
      </header>

      {loading && !game && (
        <div className="host__state">Загружаем состояние игры…</div>
      )}

      {error && !game && (
        <div className="host__state">
          <h2>Что-то пошло не так</h2>
          <p>{error}</p>
          <button className="host__retry" onClick={() => void load()}>
            Повторить
          </button>
        </div>
      )}

      {/* Состояние на экране есть, но обновление провалилось — сообщаем явно. */}
      {error && game && (
        <div className="host__banner" role="alert">
          <span>{error}</span>
          <button className="host__retry" onClick={() => void load()}>
            Повторить
          </button>
        </div>
      )}

      {game &&
        (isSetup ? (
          <SetupScreen onStarted={load} />
        ) : (
          <HostConsole game={game} onReload={load} />
        ))}
    </div>
  );
}
