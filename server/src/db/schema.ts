export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  pin TEXT NOT NULL,
  role TEXT NOT NULL,
  ministry_id TEXT
);

CREATE TABLE IF NOT EXISTS game (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  country_name TEXT NOT NULL,
  status TEXT NOT NULL,
  country_status TEXT NOT NULL,
  current_round INTEGER NOT NULL,
  summary TEXT NOT NULL,
  country_metrics TEXT NOT NULL,
  country_problems TEXT NOT NULL,
  country_events TEXT NOT NULL,
  turn_seconds INTEGER NOT NULL DEFAULT 900,
  total_rounds INTEGER NOT NULL DEFAULT 12,
  seriousness INTEGER NOT NULL DEFAULT 60
);

CREATE TABLE IF NOT EXISTS ministries (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  player_id TEXT,
  is_bot INTEGER NOT NULL DEFAULT 0,
  enabled INTEGER NOT NULL DEFAULT 1,
  state TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS political_capital (
  minister_id TEXT PRIMARY KEY,
  value INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS rounds (
  round_number INTEGER PRIMARY KEY,
  status TEXT NOT NULL,
  deadline_at TEXT
);

CREATE TABLE IF NOT EXISTS decisions (
  round_number INTEGER NOT NULL,
  ministry_id TEXT NOT NULL,
  main_problem TEXT NOT NULL,
  action TEXT NOT NULL,
  style TEXT NOT NULL,
  success_criteria TEXT NOT NULL,
  risk TEXT NOT NULL,
  public_explanation TEXT NOT NULL,
  submitted_at TEXT NOT NULL,
  PRIMARY KEY (round_number, ministry_id)
);

CREATE TABLE IF NOT EXISTS round_results (
  round_number INTEGER PRIMARY KEY,
  month_summary TEXT NOT NULL,
  external_event TEXT NOT NULL,
  country_changes TEXT NOT NULL,
  ministry_changes TEXT NOT NULL,
  new_country_problems TEXT NOT NULL,
  resolved_country_problems TEXT NOT NULL,
  political_capital_changes TEXT NOT NULL,
  rating TEXT NOT NULL,
  hidden_consequences TEXT NOT NULL,
  rating_snapshot TEXT NOT NULL DEFAULT '[]'
);

CREATE TABLE IF NOT EXISTS llm_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL,
  type TEXT NOT NULL,
  round_number INTEGER,
  input TEXT,
  final_prompt TEXT,
  raw_response TEXT,
  parsed_response TEXT,
  error TEXT
);

CREATE TABLE IF NOT EXISTS final_report (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  report TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS prompts (
  name TEXT PRIMARY KEY,
  content TEXT NOT NULL
);
`;
