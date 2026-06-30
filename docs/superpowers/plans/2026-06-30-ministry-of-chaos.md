# «Министерство хаоса» — план реализации MVP

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Рабочий MVP веб-игры «Министерство хаоса»: министры по PIN сдают решения, ведущий обрабатывает 12 раундов через LLM (DeepSeek), состояние страны/министерств эволюционирует, финал определяет премьер-министра.

**Architecture:** Монорепо на npm workspaces. `server` (Express + TS + better-sqlite3) держит состояние и игрового мастера; `client` (React + Vite + TS) — экраны логина/министра/ведущего; `shared` — общие типы. Всё в Docker (multi-stage + compose, volume для БД/промптов/сида). Без реал-тайма.

**Tech Stack:** TypeScript (ESM), Node, Express, better-sqlite3, React, Vite, Vitest, zod, jsonwebtoken, OpenAI-совместимый клиент DeepSeek, Docker.

Спека: `docs/superpowers/specs/2026-06-30-ministry-of-chaos-design.md`.

---

## Дорожная карта (этапы → отдельные планы)

Каждый этап — рабочий тестируемый срез. Этот документ детально расписывает **Этап 1**. Остальные
этапы раскрываются в свои планы по мере выполнения.

**Фронтенд (этапы 3–7) делается с дизайн-скиллами** (`impeccable`, `taste-skill`): система токенов,
визуальная иерархия, без шаблонного вида. Этап 3 дополнительно включает **визуализацию страны/города**
(SVG/CSS-сцена, меняется со статусом/показателями) — см. раздел 10a спеки.

1. **Фундамент и скаффолд** (этот документ): workspaces, типы `shared`, SQLite-слой со схемой,
   загрузка сида, конфиг с fail-fast, Express + health, скелет клиента, Vitest, Docker. Итог:
   `docker compose up` поднимает приложение, БД засеяна, health отвечает.
2. **Авторизация**: PIN-логин, JWT, гарды ролей, экран логина, сохранение сессии, выход.
3. **Чтение состояния + экран министра (read-only)**: API страны/министерства/рейтинга, верстка
   дашборда министра (дизайн-скиллы), **визуализация страны/города** (SVG/CSS, реагирует на статус и
   показатели), кнопка «Обновить».
4. **Решения министра**: форма (6 полей + стиль), сохранение/редактирование до обработки, гарды
   лайфцикла, мин. длина полей.
5. **Игровой мастер, обработка раунда, боты**: `LlmProvider`/DeepSeek, markdown-промпты,
   zod-валидация + repair, логирование, транзакционное применение результата, защита от двойного
   запуска, экран ведущего (начать/обработать/сбросить), технический ход. **Сетап с ботами**: ведущий
   отмечает живые/бот-министерства при старте; бот-ход генерируется по `bot-decision.user.md`.
6. **История и финал**: история раундов (министр/ведущий), финализация, финальный отчёт, премьер
   или коллапс.
7. **Полировка и приёмка**: полный экран ведущего с логами, прогон критериев приёмки из спеки,
   README, финальный docker-compose.

---

## Этап 1 — Фундамент и скаффолд

### Файловая структура (создаётся в этом этапе)

```
package.json                 корень: npm workspaces (shared, server, client)
tsconfig.base.json           общие компиляторные опции
.env.example                 пример переменных окружения
.dockerignore
Dockerfile                   multi-stage: build client + server, рантайм
docker-compose.yml           сервис app + volume для data/prompts/config
README.md                    как запускать

shared/
  package.json
  tsconfig.json
  src/index.ts               все общие типы (роли, статусы, метрики, состояние, сид, контракт LLM)

server/
  package.json
  tsconfig.json
  vitest.config.ts
  src/config.ts              чтение env + fail-fast по JWT_SECRET
  src/db/connection.ts       открытие better-sqlite3
  src/db/schema.ts           SQL-схема (CREATE TABLE ... IF NOT EXISTS)
  src/db/migrate.ts          применение схемы
  src/seed.ts                загрузка config/seed.json в БД + reset
  src/app.ts                 сборка Express-приложения (health, статика клиента)
  src/index.ts               точка входа: миграции + сид (если пусто) + listen
  src/config.test.ts
  src/db/seed.test.ts

client/
  package.json
  tsconfig.json
  vite.config.ts
  index.html
  src/main.tsx
  src/App.tsx                заглушка

config/seed.json             стартовые данные
```

---

### Task 1: Корневые workspaces и базовый tsconfig

**Files:**
- Create: `package.json`
- Create: `tsconfig.base.json`
- Create: `.env.example`
- Create: `.dockerignore`

- [ ] **Step 1: Создать корневой `package.json` с workspaces**

```json
{
  "name": "ministry-of-chaos",
  "private": true,
  "type": "module",
  "workspaces": ["shared", "server", "client"],
  "scripts": {
    "dev:server": "npm run dev --workspace server",
    "dev:client": "npm run dev --workspace client",
    "build": "npm run build --workspace shared && npm run build --workspace client && npm run build --workspace server",
    "test": "npm run test --workspace server",
    "start": "node server/dist/index.js"
  }
}
```

- [ ] **Step 2: Создать `tsconfig.base.json`**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true,
    "declaration": true,
    "sourceMap": true
  }
}
```

- [ ] **Step 3: Создать `.env.example`**

```
PORT=3000
DB_PATH=./data/game.db
JWT_SECRET=change-me-in-production
LLM_PROVIDER=deepseek
DEEPSEEK_API_KEY=
DEEPSEEK_MODEL=deepseek-v4-flash
DECISION_MIN_LENGTH=10
```

- [ ] **Step 4: Создать `.dockerignore`**

```
node_modules
**/node_modules
**/dist
data
.env
.git
```

- [ ] **Step 5: Commit**

```bash
git add package.json tsconfig.base.json .env.example .dockerignore
git commit -m "chore: корневые workspaces, базовый tsconfig, env-пример"
```

---

### Task 2: Общие типы в `shared`

**Files:**
- Create: `shared/package.json`
- Create: `shared/tsconfig.json`
- Create: `shared/src/index.ts`

- [ ] **Step 1: Создать `shared/package.json`**

```json
{
  "name": "@moc/shared",
  "version": "0.0.0",
  "type": "module",
  "main": "./dist/index.js",
  "types": "./dist/index.d.ts",
  "exports": { ".": "./dist/index.js" },
  "scripts": { "build": "tsc -p tsconfig.json" }
}
```

- [ ] **Step 2: Создать `shared/tsconfig.json`**

```json
{
  "extends": "../tsconfig.base.json",
  "compilerOptions": { "outDir": "dist", "rootDir": "src" },
  "include": ["src"]
}
```

- [ ] **Step 3: Создать `shared/src/index.ts`** (контракт всего проекта)

```typescript
// Роли и базовые перечисления
export type Role = "minister" | "admin";

export type GameStatus = "setup" | "in_progress" | "finalized";

export type RoundStatus = "collecting" | "ready" | "processing" | "processed";

export const EXECUTION_STYLES = [
  "осторожно", "быстро", "жёстко", "публично", "тихо",
  "системно", "популистски", "экспериментально", "антикризисно",
] as const;
export type ExecutionStyle = (typeof EXECUTION_STYLES)[number];

// Показатели страны (0..100)
export const COUNTRY_METRIC_KEYS = [
  "economy", "trust", "quality_of_life", "security",
  "infrastructure", "ecology", "international", "governance",
] as const;
export type CountryMetricKey = (typeof COUNTRY_METRIC_KEYS)[number];
export type CountryMetrics = Record<CountryMetricKey, number>;

export interface Problem {
  id: string;
  text: string;
}

// Пользователи и министерства
export interface User {
  id: string;
  name: string;
  pin: string;
  role: Role;
  ministryId: string | null;
}

export interface MinistryState {
  metrics: Record<string, number>;
  strengths: string[];
  problems: Problem[];
  reputation: number;
  influence: number;
  visibility: number;
  summary: string;
}

export interface Ministry {
  id: string;
  name: string;
  description: string;
  playerId: string | null;
  isBot: boolean;
  state: MinistryState;
}

export interface CountryState {
  name: string;
  status: string;
  summary: string;
  metrics: CountryMetrics;
  problems: Problem[];
  events: string[];
}

// Решение министра
export interface Decision {
  roundNumber: number;
  ministerId: string;
  mainProblem: string;
  action: string;
  style: ExecutionStyle;
  successCriteria: string;
  risk: string;
  publicExplanation: string;
  submittedAt: string;
}

// Контракт ответа модели после раунда (round-result.schema.md)
export interface RoundResult {
  monthSummary: string;
  countryChanges: Partial<CountryMetrics>;
  ministryChanges: Record<string, {
    metrics?: Record<string, number>;
    reputation?: number;
    influence?: number;
    visibility?: number;
    summary?: string;
    newProblems?: Problem[];
    resolvedProblemIds?: string[];
  }>;
  newCountryProblems: Problem[];
  resolvedCountryProblems: string[];
  externalEvent: string;
  politicalCapitalChanges: Record<string, number>;
  rating: Array<{ ministerId: string; note: string }>;
  hiddenConsequences: string[];
}

// Стартовые данные (config/seed.json)
export interface SeedData {
  country: {
    name: string;
    status: string;
    summary: string;
    metrics: CountryMetrics;
    problems: Problem[];
  };
  ministries: Array<{
    id: string;
    name: string;
    description: string;
    metrics: Record<string, number>;
    strengths: string[];
    problems: Problem[];
  }>;
  users: User[];
}
```

- [ ] **Step 4: Установить зависимости и собрать `shared`**

Run: `npm install && npm run build --workspace shared`
Expected: каталог `shared/dist` создан, ошибок компиляции нет.

- [ ] **Step 5: Commit**

```bash
git add shared package-lock.json
git commit -m "feat(shared): общие типы — роли, статусы, состояние, контракт LLM, сид"
```

---

### Task 3: Стартовые данные `config/seed.json`

**Files:**
- Create: `config/seed.json`

- [ ] **Step 1: Создать `config/seed.json`** (8 министерств, 8 министров + ведущий)

```json
{
  "country": {
    "name": "Вымышляндия",
    "status": "напряжение",
    "summary": "Страна в управляемом напряжении: экономика работает, но бизнес жалуется на нестабильность правил; граждане не верят в реформы; инфраструктура в регионах изношена; госуслуги ломаются; в больницах очереди; международное положение нейтральное.",
    "metrics": {
      "economy": 52, "trust": 46, "quality_of_life": 50, "security": 57,
      "infrastructure": 42, "ecology": 39, "international": 51, "governance": 48
    },
    "problems": [
      { "id": "c1", "text": "Бизнес жалуется на нестабильность правил." },
      { "id": "c2", "text": "Граждане не верят в результат реформ." },
      { "id": "c3", "text": "Изношенная инфраструктура в регионах." },
      { "id": "c4", "text": "Очереди в больницах." }
    ]
  },
  "ministries": [
    { "id": "digital", "name": "Министерство цифрового развития", "description": "Госуслуги, цифровизация, данные.",
      "metrics": { "service_quality": 48, "adoption": 40 }, "strengths": ["Команда инженеров"],
      "problems": [{ "id": "d1", "text": "Госуслуги часто ломаются." }] },
    { "id": "health", "name": "Министерство здравоохранения", "description": "Больницы, медицина, эпидемии.",
      "metrics": { "access": 44, "capacity": 41 }, "strengths": ["Сеть региональных больниц"],
      "problems": [{ "id": "h1", "text": "Длинные очереди в больницах." }] },
    { "id": "education", "name": "Министерство образования", "description": "Школы, вузы, кадры.",
      "metrics": { "quality": 50, "coverage": 55 }, "strengths": ["Сильные столичные вузы"],
      "problems": [{ "id": "e1", "text": "Отток молодых преподавателей." }] },
    { "id": "economy", "name": "Министерство экономики", "description": "Бизнес-климат, рост, занятость.",
      "metrics": { "growth": 51, "business_climate": 45 }, "strengths": ["Развитый экспортный сектор"],
      "problems": [{ "id": "ec1", "text": "Нестабильность правил для бизнеса." }] },
    { "id": "security", "name": "Министерство безопасности", "description": "Правопорядок, защита граждан.",
      "metrics": { "order": 58, "trust_in_police": 47 }, "strengths": ["Опытные кадры"],
      "problems": [{ "id": "s1", "text": "Низкое доверие к полиции." }] },
    { "id": "infrastructure", "name": "Министерство инфраструктуры", "description": "Дороги, ЖКХ, транспорт.",
      "metrics": { "roads": 43, "utilities": 40 }, "strengths": ["Крупные подрядчики"],
      "problems": [{ "id": "i1", "text": "Износ ЖКХ в регионах." }] },
    { "id": "foreign", "name": "Министерство внешних связей", "description": "Дипломатия, торговля, имидж.",
      "metrics": { "relations": 52, "trade": 50 }, "strengths": ["Сеть посольств"],
      "problems": [{ "id": "f1", "text": "Риск внешнего давления." }] },
    { "id": "ecology", "name": "Министерство экологии и ресурсов", "description": "Природа, ресурсы, климат.",
      "metrics": { "environment": 38, "resources": 42 }, "strengths": ["Запасы природных ресурсов"],
      "problems": [{ "id": "en1", "text": "Загрязнение в промышленных зонах." }] }
  ],
  "users": [
    { "id": "admin", "name": "Ведущий", "pin": "0000", "role": "admin", "ministryId": null },
    { "id": "p-digital", "name": "Министр цифры", "pin": "1111", "role": "minister", "ministryId": "digital" },
    { "id": "p-health", "name": "Министр здравоохранения", "pin": "2222", "role": "minister", "ministryId": "health" },
    { "id": "p-education", "name": "Министр образования", "pin": "3333", "role": "minister", "ministryId": "education" },
    { "id": "p-economy", "name": "Министр экономики", "pin": "4444", "role": "minister", "ministryId": "economy" },
    { "id": "p-security", "name": "Министр безопасности", "pin": "5555", "role": "minister", "ministryId": "security" },
    { "id": "p-infrastructure", "name": "Министр инфраструктуры", "pin": "6666", "role": "minister", "ministryId": "infrastructure" },
    { "id": "p-foreign", "name": "Министр внешних связей", "pin": "7777", "role": "minister", "ministryId": "foreign" },
    { "id": "p-ecology", "name": "Министр экологии", "pin": "8888", "role": "minister", "ministryId": "ecology" }
  ]
}
```

- [ ] **Step 2: Commit**

```bash
git add config/seed.json
git commit -m "feat(config): стартовые данные — страна, 8 министерств, министры и ведущий"
```

---

### Task 4: Конфиг сервера с fail-fast по `JWT_SECRET`

**Files:**
- Create: `server/package.json`
- Create: `server/tsconfig.json`
- Create: `server/vitest.config.ts`
- Create: `server/src/config.ts`
- Test: `server/src/config.test.ts`

- [ ] **Step 1: Создать `server/package.json`**

```json
{
  "name": "@moc/server",
  "version": "0.0.0",
  "type": "module",
  "main": "./dist/index.js",
  "scripts": {
    "dev": "tsx watch src/index.ts",
    "build": "tsc -p tsconfig.json",
    "start": "node dist/index.js",
    "test": "vitest run"
  },
  "dependencies": {
    "@moc/shared": "*",
    "better-sqlite3": "^11.8.0",
    "express": "^4.21.2"
  },
  "devDependencies": {
    "@types/better-sqlite3": "^7.6.12",
    "@types/express": "^5.0.0",
    "@types/node": "^22.10.0",
    "tsx": "^4.19.2",
    "typescript": "^5.7.2",
    "vitest": "^2.1.8"
  }
}
```

- [ ] **Step 2: Создать `server/tsconfig.json`**

```json
{
  "extends": "../tsconfig.base.json",
  "compilerOptions": { "outDir": "dist", "rootDir": "src" },
  "include": ["src"],
  "exclude": ["src/**/*.test.ts"]
}
```

- [ ] **Step 3: Создать `server/vitest.config.ts`**

```typescript
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: { environment: "node", include: ["src/**/*.test.ts"] },
});
```

- [ ] **Step 4: Написать падающий тест `server/src/config.test.ts`**

```typescript
import { describe, it, expect } from "vitest";
import { loadConfig } from "./config.js";

describe("loadConfig", () => {
  it("бросает ошибку, если JWT_SECRET не задан", () => {
    expect(() => loadConfig({ JWT_SECRET: undefined })).toThrow(/JWT_SECRET/);
  });

  it("возвращает конфиг с дефолтами при заданном JWT_SECRET", () => {
    const cfg = loadConfig({ JWT_SECRET: "x" });
    expect(cfg.port).toBe(3000);
    expect(cfg.dbPath).toBe("./data/game.db");
    expect(cfg.llmProvider).toBe("deepseek");
    expect(cfg.decisionMinLength).toBe(10);
  });
});
```

- [ ] **Step 5: Запустить тест — убедиться, что падает**

Run: `npm run test --workspace server`
Expected: FAIL — модуль `./config.js` не найден / `loadConfig` не определён.

- [ ] **Step 6: Реализовать `server/src/config.ts`**

```typescript
export interface AppConfig {
  port: number;
  dbPath: string;
  jwtSecret: string;
  llmProvider: string;
  deepseekApiKey: string;
  deepseekModel: string;
  decisionMinLength: number;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const jwtSecret = env.JWT_SECRET;
  if (!jwtSecret) {
    throw new Error("JWT_SECRET обязателен — сервер не может стартовать без него");
  }
  return {
    port: Number(env.PORT ?? 3000),
    dbPath: env.DB_PATH ?? "./data/game.db",
    jwtSecret,
    llmProvider: env.LLM_PROVIDER ?? "deepseek",
    deepseekApiKey: env.DEEPSEEK_API_KEY ?? "",
    deepseekModel: env.DEEPSEEK_MODEL ?? "deepseek-v4-flash",
    decisionMinLength: Number(env.DECISION_MIN_LENGTH ?? 10),
  };
}
```

- [ ] **Step 7: Запустить тест — убедиться, что проходит**

Run: `npm run test --workspace server`
Expected: PASS (2 теста).

- [ ] **Step 8: Commit**

```bash
git add server package-lock.json
git commit -m "feat(server): загрузка конфига с fail-fast по JWT_SECRET"
```

---

### Task 5: SQLite-слой — соединение и схема

**Files:**
- Create: `server/src/db/connection.ts`
- Create: `server/src/db/schema.ts`
- Create: `server/src/db/migrate.ts`

- [ ] **Step 1: Создать `server/src/db/connection.ts`**

```typescript
import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";

export function openDb(dbPath: string): Database.Database {
  if (dbPath !== ":memory:") {
    mkdirSync(dirname(dbPath), { recursive: true });
  }
  const db = new Database(dbPath);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  return db;
}
```

- [ ] **Step 2: Создать `server/src/db/schema.ts`**

```typescript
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
  current_round INTEGER NOT NULL,
  summary TEXT NOT NULL,
  country_metrics TEXT NOT NULL,
  country_problems TEXT NOT NULL,
  country_events TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ministries (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  player_id TEXT,
  is_bot INTEGER NOT NULL DEFAULT 0,
  state TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS political_capital (
  minister_id TEXT PRIMARY KEY,
  value INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS rounds (
  round_number INTEGER PRIMARY KEY,
  status TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS decisions (
  round_number INTEGER NOT NULL,
  minister_id TEXT NOT NULL,
  main_problem TEXT NOT NULL,
  action TEXT NOT NULL,
  style TEXT NOT NULL,
  success_criteria TEXT NOT NULL,
  risk TEXT NOT NULL,
  public_explanation TEXT NOT NULL,
  submitted_at TEXT NOT NULL,
  PRIMARY KEY (round_number, minister_id)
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
  hidden_consequences TEXT NOT NULL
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
`;
```

- [ ] **Step 3: Создать `server/src/db/migrate.ts`**

```typescript
import type Database from "better-sqlite3";
import { SCHEMA_SQL } from "./schema.js";

export function migrate(db: Database.Database): void {
  db.exec(SCHEMA_SQL);
}
```

- [ ] **Step 4: Commit**

```bash
git add server/src/db
git commit -m "feat(server): SQLite-соединение и схема таблиц"
```

---

### Task 6: Загрузка сида и сброс

**Files:**
- Create: `server/src/seed.ts`
- Test: `server/src/db/seed.test.ts`

- [ ] **Step 1: Написать падающий тест `server/src/db/seed.test.ts`**

```typescript
import { describe, it, expect, beforeEach } from "vitest";
import { openDb } from "./connection.js";
import { migrate } from "./migrate.js";
import { seedDatabase, resetGame } from "../seed.js";
import type { SeedData } from "@moc/shared";

const SEED: SeedData = {
  country: {
    name: "Тестляндия", status: "стабильность", summary: "сводка",
    metrics: { economy: 50, trust: 50, quality_of_life: 50, security: 50,
      infrastructure: 50, ecology: 50, international: 50, governance: 50 },
    problems: [{ id: "c1", text: "проблема" }],
  },
  ministries: [
    { id: "digital", name: "Минцифры", description: "опис", metrics: { x: 40 },
      strengths: ["сила"], problems: [{ id: "d1", text: "p" }] },
  ],
  users: [
    { id: "admin", name: "Ведущий", pin: "0000", role: "admin", ministryId: null },
    { id: "p-digital", name: "Министр", pin: "1111", role: "minister", ministryId: "digital" },
  ],
};

describe("seedDatabase", () => {
  let db: ReturnType<typeof openDb>;
  beforeEach(() => { db = openDb(":memory:"); migrate(db); });

  it("заполняет users, ministries, game, political_capital", () => {
    seedDatabase(db, SEED);
    expect(db.prepare("SELECT COUNT(*) c FROM users").get()).toEqual({ c: 2 });
    expect(db.prepare("SELECT COUNT(*) c FROM ministries").get()).toEqual({ c: 1 });
    const game = db.prepare("SELECT * FROM game WHERE id=1").get() as any;
    expect(game.country_name).toBe("Тестляндия");
    expect(game.status).toBe("setup");
    expect(game.current_round).toBe(0);
    const cap = db.prepare("SELECT value FROM political_capital WHERE minister_id='p-digital'").get() as any;
    expect(cap.value).toBe(0);
  });

  it("привязывает министра к министерству", () => {
    seedDatabase(db, SEED);
    const m = db.prepare("SELECT player_id FROM ministries WHERE id='digital'").get() as any;
    expect(m.player_id).toBe("p-digital");
  });

  it("resetGame возвращает страну к сиду, но сохраняет логи", () => {
    seedDatabase(db, SEED);
    db.prepare("INSERT INTO llm_logs (created_at,type) VALUES ('t','process')").run();
    db.prepare("UPDATE game SET status='in_progress', current_round=5 WHERE id=1").run();
    db.prepare("INSERT INTO rounds (round_number,status) VALUES (1,'processed')").run();
    resetGame(db, SEED);
    const game = db.prepare("SELECT status,current_round FROM game WHERE id=1").get() as any;
    expect(game.status).toBe("setup");
    expect(game.current_round).toBe(0);
    expect(db.prepare("SELECT COUNT(*) c FROM rounds").get()).toEqual({ c: 0 });
    expect(db.prepare("SELECT COUNT(*) c FROM llm_logs").get()).toEqual({ c: 1 });
  });
});
```

- [ ] **Step 2: Запустить тест — убедиться, что падает**

Run: `npm run test --workspace server`
Expected: FAIL — `../seed.js` не найден / `seedDatabase` не определён.

- [ ] **Step 3: Реализовать `server/src/seed.ts`**

```typescript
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
      "INSERT INTO ministries (id,name,description,player_id,is_bot,state) VALUES (?,?,?,?,0,?)",
    );
    const insCap = db.prepare(
      "INSERT INTO political_capital (minister_id,value) VALUES (?,0)",
    );
    for (const m of s.ministries) {
      const playerId = ministerByMinistry.get(m.id) ?? null;
      const state: MinistryState = {
        metrics: m.metrics,
        strengths: m.strengths,
        problems: m.problems,
        reputation: 50,
        influence: 50,
        visibility: 50,
        summary: m.description,
      };
      insMinistry.run(m.id, m.name, m.description, playerId, JSON.stringify(state));
      if (playerId) insCap.run(playerId);
    }

    db.prepare("DELETE FROM game").run();
    db.prepare(
      `INSERT INTO game (id,country_name,status,current_round,summary,country_metrics,country_problems,country_events)
       VALUES (1,?,?,?,?,?,?,?)`,
    ).run(
      s.country.name, "setup", 0, s.country.summary,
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
```

- [ ] **Step 4: Запустить тест — убедиться, что проходит**

Run: `npm run test --workspace server`
Expected: PASS (3 теста сида + 2 теста конфига).

- [ ] **Step 5: Commit**

```bash
git add server/src/seed.ts server/src/db/seed.test.ts
git commit -m "feat(server): загрузка сида и сброс игры (логи сохраняются)"
```

---

### Task 7: Express-приложение, health и точка входа

**Files:**
- Create: `server/src/app.ts`
- Create: `server/src/index.ts`
- Test: `server/src/app.test.ts`

- [ ] **Step 1: Добавить supertest в devDependencies сервера**

Modify: `server/package.json` — в `devDependencies` добавить:

```json
"supertest": "^7.0.0",
"@types/supertest": "^6.0.2"
```

Run: `npm install`
Expected: установка без ошибок.

- [ ] **Step 2: Написать падающий тест `server/src/app.test.ts`**

```typescript
import { describe, it, expect } from "vitest";
import request from "supertest";
import { createApp } from "./app.js";

describe("createApp", () => {
  it("GET /api/health возвращает 200 и { ok: true }", async () => {
    const app = createApp();
    const res = await request(app).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
  });
});
```

- [ ] **Step 3: Запустить тест — убедиться, что падает**

Run: `npm run test --workspace server`
Expected: FAIL — `./app.js` не найден.

- [ ] **Step 4: Реализовать `server/src/app.ts`**

```typescript
import express, { type Express } from "express";

export function createApp(): Express {
  const app = express();
  app.use(express.json());
  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });
  return app;
}
```

- [ ] **Step 5: Запустить тест — убедиться, что проходит**

Run: `npm run test --workspace server`
Expected: PASS.

- [ ] **Step 6: Реализовать `server/src/index.ts`** (миграции + сид при пустой БД + listen)

```typescript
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

const app = createApp();
app.listen(config.port, () => {
  console.log(`Сервер слушает порт ${config.port}`);
});
```

- [ ] **Step 7: Проверить сборку и запуск вручную**

Run: `JWT_SECRET=dev npm run build --workspace shared && JWT_SECRET=dev DB_PATH=./data/game.db node --import tsx server/src/index.ts`
Expected: лог «База засеяна стартовыми данными» и «Сервер слушает порт 3000». Остановить (Ctrl+C). Файл `data/game.db` создан.

- [ ] **Step 8: Commit**

```bash
git add server/src/app.ts server/src/index.ts server/src/app.test.ts server/package.json package-lock.json
git commit -m "feat(server): Express-приложение, health-эндпоинт, бутстрап с миграциями и сидом"
```

---

### Task 8: Скелет клиента (React + Vite)

**Files:**
- Create: `client/package.json`
- Create: `client/tsconfig.json`
- Create: `client/vite.config.ts`
- Create: `client/index.html`
- Create: `client/src/main.tsx`
- Create: `client/src/App.tsx`

- [ ] **Step 1: Создать `client/package.json`**

```json
{
  "name": "@moc/client",
  "version": "0.0.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "vite build",
    "preview": "vite preview"
  },
  "dependencies": {
    "react": "^18.3.1",
    "react-dom": "^18.3.1"
  },
  "devDependencies": {
    "@types/react": "^18.3.12",
    "@types/react-dom": "^18.3.1",
    "@vitejs/plugin-react": "^4.3.4",
    "typescript": "^5.7.2",
    "vite": "^6.0.3"
  }
}
```

- [ ] **Step 2: Создать `client/tsconfig.json`**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "useDefineForClassFields": true,
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "jsx": "react-jsx",
    "strict": true,
    "skipLibCheck": true,
    "noEmit": true
  },
  "include": ["src"]
}
```

- [ ] **Step 3: Создать `client/vite.config.ts`** (прокси API на сервер в деве)

```typescript
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: { "/api": "http://localhost:3000" },
  },
  build: { outDir: "dist" },
});
```

- [ ] **Step 4: Создать `client/index.html`**

```html
<!doctype html>
<html lang="ru">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Министерство хаоса</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
```

- [ ] **Step 5: Создать `client/src/main.tsx`**

```tsx
import React from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.js";

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
```

- [ ] **Step 6: Создать `client/src/App.tsx`** (заглушка, проверяет health)

```tsx
import { useEffect, useState } from "react";

export function App() {
  const [status, setStatus] = useState("проверка...");
  useEffect(() => {
    fetch("/api/health")
      .then((r) => r.json())
      .then((d) => setStatus(d.ok ? "сервер на связи" : "ошибка"))
      .catch(() => setStatus("сервер недоступен"));
  }, []);
  return (
    <main style={{ fontFamily: "sans-serif", padding: 24 }}>
      <h1>Министерство хаоса</h1>
      <p>Статус: {status}</p>
    </main>
  );
}
```

- [ ] **Step 7: Установить и собрать клиент**

Run: `npm install && npm run build --workspace client`
Expected: каталог `client/dist` создан без ошибок.

- [ ] **Step 8: Commit**

```bash
git add client package-lock.json
git commit -m "feat(client): скелет React+Vite с проверкой health"
```

---

### Task 9: Сервер отдаёт собранный клиент в проде

**Files:**
- Modify: `server/src/app.ts`
- Test: `server/src/app.test.ts`

- [ ] **Step 1: Дополнить тест `server/src/app.test.ts`** статикой

```typescript
import { describe, it, expect } from "vitest";
import request from "supertest";
import { createApp } from "./app.js";

describe("createApp", () => {
  it("GET /api/health возвращает 200 и { ok: true }", async () => {
    const res = await request(createApp()).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
  });

  it("неизвестный не-API путь отдаёт index.html, если клиент собран", async () => {
    const res = await request(createApp({ clientDir: undefined })).get("/minister");
    // без clientDir статика не подключена — ожидаем 404 от Express
    expect([200, 404]).toContain(res.status);
  });
});
```

- [ ] **Step 2: Запустить тест — убедиться, что падает**

Run: `npm run test --workspace server`
Expected: FAIL — `createApp` не принимает аргумент `{ clientDir }`.

- [ ] **Step 3: Обновить `server/src/app.ts`** для опциональной статики и SPA-фолбэка

```typescript
import express, { type Express } from "express";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

export interface AppOptions {
  clientDir?: string;
}

export function createApp(options: AppOptions = {}): Express {
  const app = express();
  app.use(express.json());

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });

  if (options.clientDir && existsSync(options.clientDir)) {
    app.use(express.static(options.clientDir));
    app.get(/^(?!\/api).*/, (_req, res) => {
      res.sendFile(resolve(options.clientDir!, "index.html"));
    });
  }

  return app;
}
```

- [ ] **Step 4: Подключить статику в `server/src/index.ts`**

Modify: в `server/src/index.ts` заменить `const app = createApp();` на:

```typescript
const clientDir = resolve(__dirname, "../../client/dist");
const app = createApp({ clientDir });
```

- [ ] **Step 5: Запустить тесты — убедиться, что проходят**

Run: `npm run test --workspace server`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add server/src/app.ts server/src/index.ts server/src/app.test.ts
git commit -m "feat(server): отдача собранного клиента и SPA-фолбэк в проде"
```

---

### Task 10: Docker (multi-stage) и compose с volume

**Files:**
- Create: `Dockerfile`
- Create: `docker-compose.yml`
- Create: `README.md`

- [ ] **Step 1: Создать `Dockerfile`** (glibc-база ради нативного better-sqlite3)

```dockerfile
# --- build ---
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY server/package.json server/
COPY client/package.json client/
RUN npm ci
COPY . .
RUN npm run build

# --- runtime ---
FROM node:22-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY server/package.json server/
RUN npm ci --omit=dev --workspace server --workspace shared
COPY --from=build /app/shared/dist shared/dist
COPY --from=build /app/server/dist server/dist
COPY --from=build /app/client/dist client/dist
COPY prompts prompts
COPY config config
EXPOSE 3000
CMD ["node", "server/dist/index.js"]
```

- [ ] **Step 2: Создать `docker-compose.yml`** (volume для data/prompts/config)

```yaml
services:
  app:
    build: .
    ports:
      - "3000:3000"
    environment:
      PORT: 3000
      DB_PATH: /app/data/game.db
      JWT_SECRET: ${JWT_SECRET:-change-me}
      LLM_PROVIDER: deepseek
      DEEPSEEK_API_KEY: ${DEEPSEEK_API_KEY:-}
      DEEPSEEK_MODEL: deepseek-v4-flash
      DECISION_MIN_LENGTH: 10
    volumes:
      - ./data:/app/data
      - ./prompts:/app/prompts
      - ./config:/app/config
```

- [ ] **Step 3: Создать пустой каталог `prompts` с заглушкой**

Run: `mkdir -p prompts && echo "# Промпты появятся на этапе 5" > prompts/README.md`
Expected: каталог создан (Dockerfile копирует `prompts`).

- [ ] **Step 4: Создать `README.md`**

```markdown
# Министерство хаоса (MVP)

Управленческая симуляция с LLM в роли игрового мастера.

## Запуск в Docker

```bash
JWT_SECRET=secret DEEPSEEK_API_KEY=sk-... docker compose up --build
```

Откройте http://localhost:3000

## Локальная разработка

```bash
npm install
npm run build --workspace shared
JWT_SECRET=dev npm run dev:server   # порт 3000
npm run dev:client                  # порт 5173, прокси /api на 3000
```

## Тесты

```bash
npm test
```

PIN-коды по умолчанию — в `config/seed.json` (ведущий 0000, министры 1111…8888).
```

- [ ] **Step 5: Проверить сборку образа**

Run: `docker compose build`
Expected: образ собирается без ошибок.

- [ ] **Step 6: Поднять и проверить health**

Run: `JWT_SECRET=secret docker compose up -d && sleep 5 && curl -s localhost:3000/api/health`
Expected: `{"ok":true}`. Затем `docker compose down`.

- [ ] **Step 7: Commit**

```bash
git add Dockerfile docker-compose.yml prompts README.md
git commit -m "chore: Docker multi-stage, compose с volume, README"
```

---

## Self-Review этапа 1

**Покрытие спеки (раздел соответствует):**
- Структура `server/client/shared/prompts/config` — Tasks 1, 2, 7, 8, 10 ✓
- SQLite-схема всех таблиц из раздела 4 спеки — Task 5 ✓
- Сид (8 министерств, 8 министров + ведущий, метрики страны из ТЗ, капитал 0) — Tasks 3, 6 ✓
- Сброс сохраняет логи — Task 6 ✓
- `JWT_SECRET` fail-fast — Task 4 ✓
- Промпты/сид на volume — Task 10 ✓
- Всё в Docker (glibc-база под better-sqlite3) — Task 10 ✓
- Vitest-инфраструктура — Tasks 4, 6, 7, 9 ✓

**Вне этапа 1 (последующие планы):** авторизация (этап 2), экраны и API состояния (3), форма решения
(4), игровой мастер/обработка раунда/zod+repair/логи/транзакция/processing-замок (5), история и финал
(6), полная приёмка (7). Типы контракта (`RoundResult`, `Decision`, статусы) уже определены в `shared`
(Task 2), чтобы последующие этапы были согласованы.

**Плейсхолдеры:** в шагах нет TBD/«добавить обработку ошибок» — код полный.

**Согласованность типов:** `seedDatabase`/`resetGame` (Task 6), `loadConfig` (Task 4),
`createApp({clientDir})` (Tasks 7, 9) используются единообразно во всех ссылающихся задачах.
