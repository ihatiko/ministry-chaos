import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import type { SeedData } from "@moc/shared";
import { loadConfig } from "./config.js";
import { openDb } from "./db/connection.js";
import { migrate } from "./db/migrate.js";
import { seedDatabase } from "./seed.js";
import { createApp } from "./app.js";

const __dirname = dirname(fileURLToPath(import.meta.url));

function loadSeed(): SeedData {
  const path = resolve(__dirname, "../../config/seed.json");
  return JSON.parse(readFileSync(path, "utf-8")) as SeedData;
}

const config = loadConfig();
const db = openDb(config.dbPath);
migrate(db);

const hasGame = db.prepare("SELECT COUNT(*) c FROM game").get() as { c: number };
if (hasGame.c === 0) {
  seedDatabase(db, loadSeed());
  console.log("База засеяна стартовыми данными");
}

const clientDir = resolve(__dirname, "../../client/dist");
const app = createApp({ db, config, clientDir });
app.listen(config.port, () => {
  console.log(`Сервер слушает порт ${config.port}`);
});
