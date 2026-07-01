import type { LeaderboardEntry } from "@moc/shared";

interface LeaderboardProps {
  entries: LeaderboardEntry[];
  /** id министра-текущего пользователя — для подсветки строки «вы». */
  ownMinisterId?: string | null;
  /** id министерств-ботов — для тега «бот». */
  botMinistryIds: ReadonlySet<string>;
  /** Клик по строке (по ministryId) — например, показать ход команды за прошлый раунд. */
  onSelect?: (ministryId: string) => void;
}

function capClass(capital: number): string {
  if (capital > 0) return "lead__cap lead__cap--up";
  if (capital < 0) return "lead__cap lead__cap--dn";
  return "lead__cap lead__cap--zero";
}

function capText(capital: number): string {
  if (capital > 0) return `+${capital}`;
  if (capital < 0) return `−${Math.abs(capital)}`;
  return "0";
}

/** Гонка за пост премьера: ранжированный список министров по политкапиталу. */
export function Leaderboard({
  entries,
  ownMinisterId,
  botMinistryIds,
  onSelect,
}: LeaderboardProps) {
  return (
    <div className="leaderboard">
      {entries.map((e, i) => {
        const isMe = e.ministerId === ownMinisterId;
        const isBot = botMinistryIds.has(e.ministryId);
        const cls =
          (isMe ? "lead lead--me" : "lead") + (onSelect ? " lead--click" : "");
        const inner = (
          <>
            <span className="lead__rk">{i + 1}</span>
            <span className="lead__nm">
              {e.name}
              {isBot && <span className="lead__tag">бот</span>}
              {isMe && <span className="lead__tag">вы</span>}
            </span>
            <span className={capClass(e.capital)}>{capText(e.capital)}</span>
          </>
        );
        return onSelect ? (
          <button
            key={e.ministerId}
            type="button"
            className={cls}
            aria-current={isMe ? "true" : undefined}
            onClick={() => onSelect(e.ministryId)}
            title="Показать ход команды за прошлый раунд"
          >
            {inner}
          </button>
        ) : (
          <div
            key={e.ministerId}
            className={cls}
            aria-current={isMe ? "true" : undefined}
          >
            {inner}
          </div>
        );
      })}
    </div>
  );
}
