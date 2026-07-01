// Визуальная конфигурация воксель-города: облик министерств-ориентиров (весь пул
// из 18) и пулы реплик жителей по настроению страны. Перенесено из мокапа voxel-city.html.
import type { CountryMood } from "../../shared/country-status.js";

export type TopperKind =
  | "antenna"
  | "cross"
  | "clock"
  | "spire"
  | "turrets"
  | "crane"
  | "flag"
  | "green"
  | "dome"
  | "columns"
  | "silo";

export type EmblemKind =
  | "digital"
  | "cross"
  | "school"
  | "chart"
  | "shield"
  | "gear"
  | "globe"
  | "leaf"
  | "dollar"
  | "scales"
  | "masks"
  | "wheat";

export interface MinistryVisual {
  /** Базовый цвет здания-ориентира. */
  color: number;
  /** Силуэт-навершие. */
  topper: TopperKind;
  /** Эмблема на фасаде. */
  emblem: EmblemKind;
}

// id министерства → облик. Покрывает весь пул из 18 министерств (8 из ТЗ +
// 10 опциональных, включаемых ведущим на сетапе). Совпадает с порядком/типами из мокапа.
export const MINISTRY_VISUALS: Record<string, MinistryVisual> = {
  digital: { color: 0x4f9bd8, topper: "antenna", emblem: "digital" },
  health: { color: 0xe0556b, topper: "cross", emblem: "cross" },
  education: { color: 0xe0b24d, topper: "clock", emblem: "school" },
  economy: { color: 0x57b894, topper: "spire", emblem: "chart" },
  security: { color: 0x8a8f9a, topper: "turrets", emblem: "shield" },
  infrastructure: { color: 0xc77b3a, topper: "crane", emblem: "gear" },
  foreign: { color: 0x6b8ad8, topper: "flag", emblem: "globe" },
  ecology: { color: 0x6fb86a, topper: "green", emblem: "leaf" },
  finance: { color: 0x5fc7b0, topper: "dome", emblem: "dollar" },
  justice: { color: 0xb06bd8, topper: "columns", emblem: "scales" },
  culture: { color: 0xd86b9a, topper: "dome", emblem: "masks" },
  agriculture: { color: 0x9ab84d, topper: "silo", emblem: "wheat" },
  energy: { color: 0xe8a13a, topper: "spire", emblem: "gear" },
  transport: { color: 0x4a90c2, topper: "crane", emblem: "gear" },
  labor: { color: 0x57a89a, topper: "columns", emblem: "scales" },
  science: { color: 0x7b6bd8, topper: "antenna", emblem: "digital" },
  industry: { color: 0x7a7d86, topper: "turrets", emblem: "gear" },
  defense: { color: 0x6a7060, topper: "turrets", emblem: "shield" },
};

const FALLBACK_VISUAL: MinistryVisual = {
  color: 0x7d7782,
  topper: "spire",
  emblem: "chart",
};

export function ministryVisual(id: string): MinistryVisual {
  return MINISTRY_VISUALS[id] ?? FALLBACK_VISUAL;
}

// Реплики жителей — статический пул на каждое настроение (без LLM на этом этапе).
export const MOOD_PHRASES: Record<CountryMood, readonly string[]> = {
  prosperity: [
    "Жить стало легче!",
    "Открыли новый парк",
    "Зарплату подняли",
    "В больнице без очереди",
    "Дороги починили",
    "Город хорошеет",
    "Дети пошли в новую школу",
    "Спокойно как-то",
  ],
  stability: [
    "Вроде всё ровно",
    "Автобус по расписанию",
    "Цены держатся",
    "Работа есть",
    "Без сюрпризов",
    "Тихий месяц",
    "Дела идут",
    "Жить можно",
  ],
  tension: [
    "Опять цены растут…",
    "Где автобус?",
    "Слышали про утечку?",
    "Зарплату задержали",
    "В больнице очередь",
    "Дороги — ужас",
    "Будет ли реформа?",
    "Налоги давят",
    "Когда починят ЖКХ?",
    "Тревожно как-то…",
    "Что с экологией?",
    "Доверия нет",
  ],
  crisis: [
    "Цены взлетели!",
    "Где наши деньги?",
    "Очереди за всем",
    "Свет опять отключили",
    "Больницы переполнены",
    "Работу сократили",
    "Так больше нельзя",
    "Скандал за скандалом",
    "ЖКХ развалилось",
    "Доверия ноль",
  ],
  collapse: [
    "Спасайся кто может!",
    "Магазины пусты",
    "Воды нет!",
    "Всё рушится…",
    "Куда бежать?",
    "Власти молчат",
    "Хаос на улицах",
    "Никому не верю",
  ],
};
