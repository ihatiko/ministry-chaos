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
