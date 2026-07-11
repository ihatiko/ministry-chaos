export interface AppConfig {
  port: number;
  dbPath: string;
  jwtSecret: string;
  llmProvider: string;
  deepseekApiKey: string;
  deepseekModel: string;
  decisionMinLength: number;
}

// Положительное целое из env или дефолт. Отсекает NaN/≤0/дробное — иначе
// «мусорная» переменная молча ломала бы логику (напр. NaN в decisionMinLength
// отключает проверку минимальной длины: `len < NaN` всегда false).
function positiveIntEnv(raw: string | undefined, fallback: number): number {
  if (raw === undefined) return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.floor(n);
}

// Минимальная длина секрета HS256. Короткий/угадываемый секрет позволяет
// офлайн-подбор и подделку токенов — требуем не меньше 32 символов.
const MIN_SECRET_LEN = 32;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const jwtSecret = env.JWT_SECRET;
  if (!jwtSecret) {
    throw new Error("JWT_SECRET обязателен — сервер не может стартовать без него");
  }
  if (jwtSecret.length < MIN_SECRET_LEN) {
    throw new Error(
      `JWT_SECRET слишком короткий: нужно ≥${MIN_SECRET_LEN} символов (сейчас ${jwtSecret.length})`,
    );
  }
  return {
    port: positiveIntEnv(env.PORT, 3000),
    dbPath: env.DB_PATH ?? "./data/game.db",
    jwtSecret,
    llmProvider: env.LLM_PROVIDER ?? "deepseek",
    deepseekApiKey: env.DEEPSEEK_API_KEY ?? "",
    deepseekModel: env.DEEPSEEK_MODEL ?? "deepseek-v4-flash",
    decisionMinLength: positiveIntEnv(env.DECISION_MIN_LENGTH, 10),
  };
}
