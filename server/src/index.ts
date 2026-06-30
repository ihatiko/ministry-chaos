import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { loadConfig } from "./config.js";
import { openDb } from "./db/connection.js";
import { migrate } from "./db/migrate.js";
import { seedDatabase } from "./seed.js";
import { loadSeed } from "./seed-loader.js";
import { createProvider } from "./llm/factory.js";
import { createApp } from "./app.js";

const __dirname = dirname(fileURLToPath(import.meta.url));

const config = loadConfig();
const db = openDb(config.dbPath);
migrate(db);

const hasGame = db.prepare("SELECT COUNT(*) c FROM game").get() as { c: number };
if (hasGame.c === 0) {
  seedDatabase(db, loadSeed());
  console.log("База засеяна стартовыми данными");
}

const clientDir = resolve(__dirname, "../../client/dist");
const provider = createProvider(config);
const app = createApp({ db, config, clientDir, provider });
app.listen(config.port, () => {
  console.log(`Сервер слушает порт ${config.port}`);
});
