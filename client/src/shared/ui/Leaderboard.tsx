import type { LeaderboardEntry } from "@moc/shared";

interface LeaderboardProps {
  entries: LeaderboardEntry[];
  /** id министра-текущего пользователя — для подсветки строки «вы». */
  ownMinisterId?: string | null;
  /** id министерств-ботов — для тега «бот». */
  botMinistryIds: ReadonlySet<string>;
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
}: LeaderboardProps) {
  return (
    <div className="leaderboard">
      {entries.map((e, i) => {
        const isMe = e.ministerId === ownMinisterId;
        const isBot = botMinistryIds.has(e.ministryId);
        return (
          <div
            key={e.ministerId}
            className={isMe ? "lead lead--me" : "lead"}
            aria-current={isMe ? "true" : undefined}
          >
            <span className="lead__rk">{i + 1}</span>
            <span className="lead__nm">
              {e.name}
              {isBot && <span className="lead__tag">бот</span>}
              {isMe && <span className="lead__tag">вы</span>}
            </span>
            <span className={capClass(e.capital)}>{capText(e.capital)}</span>
          </div>
        );
      })}
    </div>
  );
}
