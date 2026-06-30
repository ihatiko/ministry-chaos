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
}

// round_results целиком (JSON распарсен) — для ведущего/применения раунда
export interface StoredRoundResult extends RoundResult {
  roundNumber: number;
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
  };
}

export function getHistory(db: Database.Database): StoredRoundResult[] {
  const rows = db
    .prepare(
      `SELECT round_number, month_summary, external_event, country_changes,
              ministry_changes, new_country_problems, resolved_country_problems,
              political_capital_changes, rating, hidden_consequences
       FROM round_results ORDER BY round_number`,
    )
    .all() as RoundResultRow[];
  return rows.map(mapRow);
}

interface UserLite {
  id: string;
  name: string;
  ministryId: string | null;
}

// Министры, ключ = ministryId (rating/капитал в round_results ключуются по ministryId)
function loadMinistersByMinistry(db: Database.Database): Map<string, UserLite> {
  const rows = db
    .prepare("SELECT id, name, ministry_id FROM users WHERE role = 'minister'")
    .all() as Array<{ id: string; name: string; ministry_id: string | null }>;
  const byMinistry = new Map<string, UserLite>();
  for (const r of rows) {
    if (r.ministry_id) {
      byMinistry.set(r.ministry_id, { id: r.id, name: r.name, ministryId: r.ministry_id });
    }
  }
  return byMinistry;
}

// История для министра: сводка месяца, внешнее событие, изменения страны и СВОЕГО
// министерства, рейтинг. Сырые решения других министров НЕ раскрываются.
export function getMinisterHistory(
  db: Database.Database,
  ministryId: string | null,
): HistoryEntry[] {
  const results = getHistory(db);
  if (results.length === 0) return [];
  const ministers = loadMinistersByMinistry(db);
  return results.map((r) => {
    // ratingSnapshot обогащаем именем/министром из users по ministryId; капитал берём
    // из изменений раунда (абсолютного снимка по раунду схема не хранит).
    const ratingSnapshot: LeaderboardEntry[] = r.rating.map((entry) => {
      const u = ministers.get(entry.ministryId);
      return {
        ministerId: u?.id ?? entry.ministryId,
        name: u?.name ?? entry.ministryId,
        ministryId: entry.ministryId,
        capital: r.politicalCapitalChanges[entry.ministryId] ?? 0,
      };
    });
    const ownMinistryChange =
      ministryId != null ? r.ministryChanges[ministryId] : undefined;
    return {
      roundNumber: r.roundNumber,
      monthSummary: r.monthSummary,
      externalEvent: r.externalEvent,
      countryChanges: r.countryChanges as Partial<CountryMetrics>,
      ratingSnapshot,
      ...(ownMinistryChange !== undefined ? { ownMinistryChange } : {}),
    };
  });
}
