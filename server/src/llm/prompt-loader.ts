import type Database from "better-sqlite3";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

// Папка с markdown-промптами. По умолчанию — /prompts в корне репозитория
// (на volume/bind-mount в docker — редактируется без пересборки образа).
// Этот модуль лежит в server/src/llm → ../../../prompts = корень.
// В сборке structure сохраняется: server/dist/llm → ../../../prompts.
const DEFAULT_PROMPTS_DIR = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../../prompts",
);

export function promptsDir(): string {
  return process.env.PROMPTS_DIR ?? DEFAULT_PROMPTS_DIR;
}

// Промпты, доступные ведущему для просмотра/редактирования (порядок = порядок в UI).
// schema-файлы влияют на парсинг ответа модели — правятся на свой риск.
export const PROMPT_NAMES = [
  "game-master.system.md",
  "process-round.user.md",
  "round-result.schema.md",
  "bot-decision.user.md",
  "final-summary.user.md",
  "final-report.schema.md",
] as const;

export type PromptName = (typeof PROMPT_NAMES)[number];

export function isKnownPrompt(name: string): name is PromptName {
  return (PROMPT_NAMES as readonly string[]).includes(name);
}

function readPromptFile(name: string): string {
  return readFileSync(resolve(promptsDir(), name), "utf-8");
}

/** Кастомная версия промпта из БД (если ведущий её сохранил), иначе null. */
export function getPromptOverride(
  db: Database.Database,
  name: string,
): string | null {
  const row = db
    .prepare("SELECT content FROM prompts WHERE name = ?")
    .get(name) as { content: string } | undefined;
  return row?.content ?? null;
}

/** Итоговый текст промпта: кастом из БД, иначе файл-дефолт (без подстановки vars). */
export function getPromptContent(db: Database.Database, name: string): string {
  return getPromptOverride(db, name) ?? readPromptFile(name);
}

/** Файл-дефолт промпта (для «сбросить к исходному» в UI). */
export function getPromptDefault(name: string): string {
  return readPromptFile(name);
}

export function setPromptOverride(
  db: Database.Database,
  name: string,
  content: string,
): void {
  db.prepare(
    "INSERT INTO prompts (name, content) VALUES (?, ?) " +
      "ON CONFLICT(name) DO UPDATE SET content = excluded.content",
  ).run(name, content);
}

/** Убрать кастом — вернуться к файлу-дефолту. */
export function resetPromptOverride(db: Database.Database, name: string): void {
  db.prepare("DELETE FROM prompts WHERE name = ?").run(name);
}

/**
 * Прочитать промпт и подставить плейсхолдеры {{key}}. Если передан db и для
 * промпта есть кастом — берём его, иначе файл-дефолт. Подстановка через
 * split/join (не regex) — безопасна к спецсимволам в значениях.
 */
export function loadPrompt(
  name: string,
  vars: Record<string, string> = {},
  db?: Database.Database,
): string {
  const raw = db ? getPromptContent(db, name) : readPromptFile(name);
  let out = raw;
  for (const [key, value] of Object.entries(vars)) {
    out = out.split(`{{${key}}}`).join(value);
  }
  return out;
}
