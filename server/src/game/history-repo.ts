import type Database from "better-sqlite3";
import type {
  CountryMetrics,
  HistoryEntry,
  LeaderboardEntry,
  RoundResult,
} from "@moc/shared";

interface RoundResultRow {
  round_number: number;
  month_summary: string;
  external_event: string;
  country_changes: string;
  ministry_changes: string;
  new_country_problems: string;
  resolved_country_problems: string;
  political_capital_changes: string;
  rating: string;
  hidden_consequences: string;
  rating_snapshot: string;
}

// round_results целиком (JSON распарсен) — для ведущего/применения раунда.
// ratingSnapshot — абсолютный лидерборд (LeaderboardEntry[]) ПОСЛЕ применения раунда.
export interface StoredRoundResult extends RoundResult {
  roundNumber: number;
  ratingSnapshot: LeaderboardEntry[];
}

function mapRow(row: RoundResultRow): StoredRoundResult {
  return {
    roundNumber: row.round_number,
    monthSummary: row.month_summary,
    externalEvent: row.external_event,
    countryChanges: JSON.parse(row.country_changes),
    ministryChanges: JSON.parse(row.ministry_changes),
    newCountryProblems: JSON.parse(row.new_country_problems),
    resolvedCountryProblems: JSON.parse(row.resolved_country_problems),
    politicalCapitalChanges: JSON.parse(row.political_capital_changes),
    rating: JSON.parse(row.rating),
    hiddenConsequences: JSON.parse(row.hidden_consequences),
    ratingSnapshot: JSON.parse(row.rating_snapshot),
  };
}

export function getHistory(db: Database.Database): StoredRoundResult[] {
  const rows = db
    .prepare(
      `SELECT round_number, month_summary, external_event, country_changes,
              ministry_changes, new_country_problems, resolved_country_problems,
              political_capital_changes, rating, hidden_consequences, rating_snapshot
       FROM round_results ORDER BY round_number`,
    )
    .all() as RoundResultRow[];
  return rows.map(mapRow);
}

// История для министра: сводка месяца, внешнее событие, изменения страны и СВОЕГО
// министерства, АБСОЛЮТНЫЙ рейтинг на момент раунда. Сырые решения других министров
// НЕ раскрываются (в HistoryEntry их попросту нет).
export function getMinisterHistory(
  db: Database.Database,
  ministryId: string | null,
): HistoryEntry[] {
  const results = getHistory(db);
  return results.map((r) => {
    const ownMinistryChange =
      ministryId != null ? r.ministryChanges[ministryId] : undefined;
    return {
      roundNumber: r.roundNumber,
      monthSummary: r.monthSummary,
      externalEvent: r.externalEvent,
      countryChanges: r.countryChanges as Partial<CountryMetrics>,
      // абсолютный снимок капитала по всем министрам ПОСЛЕ применения раунда
      ratingSnapshot: r.ratingSnapshot,
      ...(ownMinistryChange !== undefined ? { ownMinistryChange } : {}),
    };
  });
}
