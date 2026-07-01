import type {
  AdminRoundView,
  AdminSetupView,
  Decision,
  LlmLogView,
} from "@moc/shared";

// Включённые в партию по умолчанию министерства (8 из ТЗ) — для in-game вью раунда.
export const MINISTRIES: Array<[string, string, boolean]> = [
  ["digital", "Министерство цифрового развития", false],
  ["health", "Министерство здравоохранения", false],
  ["education", "Министерство образования", false],
  ["economy", "Министерство экономики", false],
  ["security", "Министерство безопасности", true],
  ["infrastructure", "Министерство инфраструктуры", false],
  ["foreign", "Министерство внешних связей", false],
  ["ecology", "Министерство экологии и ресурсов", true],
];

// Полный пул из 18 министерств для экрана настройки: [id, name, isBot, enabled].
// Первые 8 — включены по умолчанию (как в сиде), остальные 10 — выключены.
const SETUP_POOL: Array<[string, string, boolean, boolean]> = [
  ...MINISTRIES.map(
    ([id, name, isBot]) => [id, name, isBot, true] as [string, string, boolean, boolean],
  ),
  ["finance", "Министерство финансов", false, false],
  ["justice", "Министерство юстиции", false, false],
  ["culture", "Министерство культуры", false, false],
  ["agriculture", "Министерство сельского хозяйства", false, false],
  ["energy", "Министерство энергетики", false, false],
  ["transport", "Министерство транспорта", false, false],
  ["labor", "Министерство труда и соцзащиты", false, false],
  ["science", "Министерство науки", false, false],
  ["industry", "Министерство промышленности", false, false],
  ["defense", "Министерство обороны", false, false],
];

export function makeSetupView(): AdminSetupView {
  return {
    countryName: "Вымышляндия",
    countrySummary: "Стартовая сводка страны.",
    countryStatus: "напряжение",
    countryMetrics: {
      economy: 52, trust: 46, quality_of_life: 50, security: 57,
      infrastructure: 42, ecology: 39, international: 51, governance: 48,
    },
    countryProblems: [{ id: "c1", text: "Тестовая проблема страны" }],
    turnMinutes: 15,
    totalRounds: 12,
    seriousness: 60,
    ministries: SETUP_POOL.map(([id, name, isBot, enabled], i) => ({
      id,
      name,
      isBot,
      enabled,
      playerName: isBot ? "" : `Игрок ${i + 1}`,
      pin: String(1000 + i),
      description: `Описание ${name}`,
      reputation: 50,
      influence: 50,
      visibility: 50,
      metrics: { quality: 48, coverage: 40 },
      strengths: [`Сила ${name}`],
      problems: [{ id: `${id}-p1`, text: `Проблема ${name}.` }],
    })),
  };
}

function decisionFor(id: string): Decision {
  return {
    roundNumber: 3,
    ministerId: id,
    mainProblem: `Главная проблема ${id} в этом месяце.`,
    action: `Главное действие ${id} на месяц.`,
    style: "системно",
    successCriteria: `Критерий успеха ${id}.`,
    risk: `Риск ${id} в этом месяце.`,
    publicExplanation: `Объяснение обществу от ${id}.`,
    submittedAt: "2026-06-30T10:00:00.000Z",
  };
}

export function makeRoundView(): AdminRoundView {
  return {
    roundNumber: 3,
    roundStatus: "collecting",
    gameStatus: "in_progress",
    deadlineAt: null,
    submissions: MINISTRIES.map(([id, name, isBot]) => {
      // Сдали: digital и health; остальные — нет.
      const submitted = id === "digital" || id === "health";
      return {
        ministryId: id,
        ministryName: name,
        isBot,
        submitted,
        decision: submitted ? decisionFor(id) : null,
      };
    }),
  };
}

export function makeLogs(): LlmLogView[] {
  return [
    {
      id: 2,
      createdAt: "2026-06-30T10:05:00.000Z",
      type: "process-round",
      roundNumber: 3,
      input: "вход раунда",
      finalPrompt: "СИСТЕМНЫЙ ПРОМПТ\n=== USER ===\nсостояние",
      rawResponse: '{"monthSummary":"месяц прошёл"}',
      parsedResponse: '{"monthSummary":"месяц прошёл"}',
      error: null,
    },
    {
      id: 1,
      createdAt: "2026-06-30T10:04:00.000Z",
      type: "bot-decision",
      roundNumber: 3,
      input: "вход бота",
      finalPrompt: "бот-промпт",
      rawResponse: "мусор",
      parsedResponse: null,
      error: "Ответ не распарсился",
    },
  ];
}
