import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import type { SeedData } from "@moc/shared";

// Загрузка стартового сида (config/seed.json) — дефолты «из коробки».
// Переиспользуется на старте (index.ts) и при сбросе игры (POST /api/admin/reset).
export function loadSeed(): SeedData {
  const here = dirname(fileURLToPath(import.meta.url));
  const path = resolve(here, "../../config/seed.json");
  return JSON.parse(readFileSync(path, "utf-8")) as SeedData;
}
