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

// Прочитать промпт-файл и подставить плейсхолдеры {{key}}.
// Подстановка через split/join (а не regex) — безопасна к спецсимволам в значениях.
export function loadPrompt(
  name: string,
  vars: Record<string, string> = {},
): string {
  const raw = readFileSync(resolve(promptsDir(), name), "utf-8");
  let out = raw;
  for (const [key, value] of Object.entries(vars)) {
    out = out.split(`{{${key}}}`).join(value);
  }
  return out;
}
