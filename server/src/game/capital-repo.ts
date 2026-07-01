import type Database from "better-sqlite3";
import type { LeaderboardEntry } from "@moc/shared";

interface LeaderboardRow {
  minister_id: string;
  name: string;
  ministry_id: string | null;
  capital: number;
}

// Лидерборд по политическому капиталу: капитал DESC, при равенстве — имя ASC.
// Источник истины порядка — капитал (детерминированно), а не нарратив модели.
// В рейтинг попадают только министры enabled-министерств (выключенные не участвуют).
export function getLeaderboard(db: Database.Database): LeaderboardEntry[] {
  const rows = db
    .prepare(
      `SELECT pc.minister_id AS minister_id, u.name AS name,
              u.ministry_id AS ministry_id, pc.value AS capital
       FROM political_capital pc
       JOIN users u ON u.id = pc.minister_id
       JOIN ministries m ON m.id = u.ministry_id AND m.enabled = 1
       ORDER BY pc.value DESC, u.name ASC`,
    )
    .all() as LeaderboardRow[];
  return rows.map((r) => ({
    ministerId: r.minister_id,
    name: r.name,
    ministryId: r.ministry_id ?? "",
    capital: r.capital,
  }));
}
