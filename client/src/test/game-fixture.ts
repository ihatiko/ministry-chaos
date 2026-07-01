import type {
  GameStateDTO,
  LeaderboardEntry,
  MinistryDetail,
  MinistrySummary,
} from "@moc/shared";

const MINISTRIES: Array<[string, string]> = [
  ["digital", "Министерство цифрового развития"],
  ["health", "Министерство здравоохранения"],
  ["education", "Министерство образования"],
  ["economy", "Министерство экономики"],
  ["security", "Министерство безопасности"],
  ["infrastructure", "Министерство инфраструктуры"],
  ["foreign", "Министерство внешних связей"],
  ["ecology", "Министерство экологии и ресурсов"],
];

const BOTS = new Set(["security", "ecology"]);

const ownMinistry: MinistryDetail = {
  id: "digital",
  name: "Министерство цифрового развития",
  description: "Цифра",
  playerId: "u-digital",
  isBot: false,
  enabled: true,
  state: {
    metrics: { service_quality: 48, adoption: 40 },
    strengths: ["Команда инженеров"],
    problems: [{ id: "d1", text: "Госуслуги часто ломаются." }],
    reputation: 54,
    influence: 49,
    visibility: 61,
    summary: "Министерство на виду, но репутация хрупкая.",
  },
};

export function makeGameState(): GameStateDTO {
  const ministries: MinistrySummary[] = MINISTRIES.map(([id, name], i) => ({
    id,
    name,
    isBot: BOTS.has(id),
    enabled: true,
    reputation: 50 + i,
    influence: 45 + i,
    visibility: 40 + i,
    problemsCount: i % 3,
  }));

  const leaderboard: LeaderboardEntry[] = MINISTRIES.map(([id], i) => ({
    ministerId: `u-${id}`,
    name: `Министр ${id}`,
    ministryId: id,
    capital: 30 - i * 5,
  }));

  return {
    country: {
      name: "Вымышляндия",
      status: "напряжение",
      summary:
        "Экономика работает, но граждане не верят в реформы, а инфраструктура изношена.",
      metrics: {
        economy: 52,
        trust: 46,
        quality_of_life: 50,
        security: 57,
        infrastructure: 42,
        ecology: 39,
        international: 51,
        governance: 48,
      },
      problems: [
        { id: "c1", text: "Нестабильность правил для бизнеса" },
        { id: "c2", text: "Недоверие к реформам" },
      ],
      events: ["Утечка данных в госуслугах вызвала волну недоверия."],
    },
    round: { number: 3, status: "collecting", deadlineAt: null },
    gameStatus: "in_progress",
    totalRounds: 12,
    ministries,
    leaderboard,
    ownMinistry,
    decisionEditable: true,
  };
}
