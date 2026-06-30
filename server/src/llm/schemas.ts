import { z } from "zod";
import { EXECUTION_STYLES } from "@moc/shared";
import type { DecisionInput, FinalReport, RoundResult } from "@moc/shared";
import type { LlmMessage } from "./provider.js";

// --- Схемы ответов модели ---

const ProblemSchema = z.object({ id: z.string(), text: z.string() });

// Дельты по показателям/полям — числа (могут быть отрицательными). Ключи лениво
// (z.record), движок применяет только известные ключи и клампит в 0..100.
const numberRecord = z.record(z.string(), z.number());

const MinistryChangeSchema = z.object({
  metrics: numberRecord.optional(),
  reputation: z.number().optional(),
  influence: z.number().optional(),
  visibility: z.number().optional(),
  summary: z.string().optional(),
  newProblems: z.array(ProblemSchema).optional(),
  resolvedProblemIds: z.array(z.string()).optional(),
});

// Точно отражает round-result.schema.md. Необязательные коллекции имеют дефолты,
// чтобы модель могла их опустить, но структура и monthSummary — обязательны.
export const RoundResultSchema = z.object({
  monthSummary: z.string().min(1),
  countryChanges: numberRecord.default({}),
  ministryChanges: z.record(z.string(), MinistryChangeSchema).default({}),
  newCountryProblems: z.array(ProblemSchema).default([]),
  resolvedCountryProblems: z.array(z.string()).default([]),
  externalEvent: z.string().default(""),
  politicalCapitalChanges: numberRecord.default({}),
  rating: z.array(z.object({ ministryId: z.string(), note: z.string() })).default([]),
  hiddenConsequences: z.array(z.string()).default([]),
});

// Ход бот-министерства: те же 6 полей, что и у живого министра + стиль из списка.
export const BotDecisionSchema = z.object({
  mainProblem: z.string().min(1),
  action: z.string().min(1),
  style: z.enum(EXECUTION_STYLES),
  successCriteria: z.string().min(1),
  risk: z.string().min(1),
  publicExplanation: z.string().min(1),
});

// Награда/антинаграда министерству — ссылка по ministryId + обоснование.
const MinisterAwardSchema = z.object({
  ministryId: z.string().min(1),
  reason: z.string().min(1),
});

// Финальный отчёт (final-report.schema.md). primeMinister допускает null (коллапс).
// collapseExplanation необязателен; движок финализации сам обеспечивает инвариант
// «коллапс ⇒ нет премьера + есть объяснение».
export const FinalReportSchema = z.object({
  countryOutcome: z.enum(["успех", "стабильность", "кризис", "коллапс"]),
  primeMinister: z
    .object({ ministryId: z.string().min(1), reason: z.string().min(1) })
    .nullable()
    .default(null),
  mostUsefulMinister: MinisterAwardSchema,
  mostDangerousMinister: MinisterAwardSchema,
  chaosSource: MinisterAwardSchema,
  bestCrisisManager: MinisterAwardSchema,
  yearReview: z.string().min(1),
  collapseExplanation: z
    .object({
      whyNoWinner: z.string().min(1),
      mainCulprit: z.string().min(1),
      whoTriedToSave: z.string().min(1),
      lesson: z.string().min(1),
    })
    .optional(),
});

export type ParseResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: string };

// JSON.parse + zod.safeParse в одном; ошибки — человекочитаемой строкой для логов/repair.
export function safeParse<T>(schema: z.ZodType<T>, raw: string): ParseResult<T> {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch (e) {
    return { ok: false, error: `Невалидный JSON: ${(e as Error).message}` };
  }
  const res = schema.safeParse(json);
  if (!res.success) {
    return { ok: false, error: res.error.message };
  }
  return { ok: true, value: res.data };
}

export function parseRoundResult(raw: string): ParseResult<RoundResult> {
  return safeParse(RoundResultSchema, raw) as ParseResult<RoundResult>;
}

export function parseBotDecision(raw: string): ParseResult<DecisionInput> {
  return safeParse(BotDecisionSchema, raw) as ParseResult<DecisionInput>;
}

export function parseFinalReport(raw: string): ParseResult<FinalReport> {
  return safeParse(FinalReportSchema, raw) as ParseResult<FinalReport>;
}

// Сообщения для одной авто-попытки repair: отдаём модели её сырой ответ + схему +
// ошибку валидации и просим вернуть исправленный json.
export function buildRepairMessages(
  rawResponse: string,
  schemaDoc: string,
  error: string,
): LlmMessage[] {
  return [
    {
      role: "system",
      content:
        "Ты чинишь невалидный json-ответ под заданную схему. Верни строго один " +
        "корректный json-объект, без markdown и пояснений.",
    },
    {
      role: "user",
      content:
        `Твой предыдущий ответ не прошёл валидацию.\n\n` +
        `Ошибка валидации:\n${error}\n\n` +
        `Требуемая схема:\n${schemaDoc}\n\n` +
        `Твой исходный ответ:\n${rawResponse}\n\n` +
        `Верни исправленный json-объект (только json).`,
    },
  ];
}

// Краткая схема бот-решения для repair (round-result имеет свой .md-файл).
export const BOT_DECISION_SCHEMA_DOC = `Строго один json-объект с полями:
{
  "mainProblem": "строка",
  "action": "строка",
  "style": "одно из: ${EXECUTION_STYLES.join(", ")}",
  "successCriteria": "строка",
  "risk": "строка",
  "publicExplanation": "строка"
}`;
