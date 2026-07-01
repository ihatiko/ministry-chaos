import type Database from "better-sqlite3";
import type { SeedData, MinistryState } from "@moc/shared";

export function seedDatabase(db: Database.Database, seed: SeedData): void {
  const tx = db.transaction((s: SeedData) => {
    db.prepare("DELETE FROM users").run();
    db.prepare("DELETE FROM ministries").run();
    db.prepare("DELETE FROM political_capital").run();

    const insUser = db.prepare(
      "INSERT INTO users (id,name,pin,role,ministry_id) VALUES (?,?,?,?,?)",
    );
    for (const u of s.users) {
      insUser.run(u.id, u.name, u.pin, u.role, u.ministryId);
    }

    const ministerByMinistry = new Map<string, string>();
    for (const u of s.users) {
      if (u.role === "minister" && u.ministryId) {
        ministerByMinistry.set(u.ministryId, u.id);
      }
    }

    const insMinistry = db.prepare(
      "INSERT INTO ministries (id,name,description,player_id,is_bot,enabled,state) VALUES (?,?,?,?,0,?,?)",
    );
    const insCap = db.prepare(
      "INSERT INTO political_capital (minister_id,value) VALUES (?,0)",
    );
    for (const m of s.ministries) {
      const playerId = ministerByMinistry.get(m.id) ?? null;
      // По умолчанию министерство включено (поле сида может его выключить).
      const enabled = m.enabled === false ? 0 : 1;
      const state: MinistryState = {
        metrics: m.metrics,
        strengths: m.strengths,
        problems: m.problems,
        reputation: 50,
        influence: 50,
        visibility: 50,
        summary: m.description,
      };
      insMinistry.run(m.id, m.name, m.description, playerId, enabled, JSON.stringify(state));
      if (playerId) insCap.run(playerId);
    }

    db.prepare("DELETE FROM game").run();
    db.prepare(
      `INSERT INTO game (id,country_name,status,country_status,current_round,summary,country_metrics,country_problems,country_events)
       VALUES (1,?,?,?,?,?,?,?,?)`,
    ).run(
      s.country.name, "setup", s.country.status, 0, s.country.summary,
      JSON.stringify(s.country.metrics), JSON.stringify(s.country.problems), JSON.stringify([]),
    );
  });
  tx(seed);
}

export function resetGame(db: Database.Database, seed: SeedData): void {
  const tx = db.transaction(() => {
    db.prepare("DELETE FROM rounds").run();
    db.prepare("DELETE FROM decisions").run();
    db.prepare("DELETE FROM round_results").run();
    db.prepare("DELETE FROM final_report").run();
    seedDatabase(db, seed); // логи (llm_logs) намеренно не трогаем
  });
  tx();
}
