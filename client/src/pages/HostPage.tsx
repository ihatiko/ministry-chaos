import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { GameStateDTO } from "@moc/shared";
import { useAuth } from "../features/auth/auth-context.js";
import { api, ApiError } from "../shared/api/client.js";
import { Pill } from "../shared/ui/index.js";
import { SetupScreen } from "../features/host/SetupScreen.js";
import { HostConsole } from "../features/host/HostConsole.js";
import "../features/host/host.css";

function monthLabel(game: GameStateDTO): string {
  if (game.gameStatus === "setup" || game.round.status === "setup") {
    return "Настройка";
  }
  return `Месяц ${String(game.round.number).padStart(2, "0")} / 12`;
}

export function HostPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [game, setGame] = useState<GameStateDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setGame(await api<GameStateDTO>("/game"));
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

  const avatar = (user?.name ?? "?").trim().charAt(0).toUpperCase();
  const isSetup = game?.gameStatus === "setup";

  return (
    <div className="host">
      <header className="host__bar">
        <div className="host__wrap host__bar-in">
          <span className="host__word">
            Министерство <b>хаоса</b>
          </span>
          <span className="host__role">пульт ведущего</span>
          <span className="host__spacer" />
          {game && (
            <span className="host__round-chip">
              <Pill>{monthLabel(game)}</Pill>
            </span>
          )}
          <button
            className="host__refresh"
            onClick={() => void load()}
            disabled={loading}
          >
            Обновить
          </button>
          <span className="host__who">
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

      {game &&
        (isSetup ? (
          <SetupScreen onStarted={load} />
        ) : (
          <HostConsole game={game} onReload={load} />
        ))}
    </div>
  );
}
