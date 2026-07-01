// Нарративный статус страны (свободный текст от модели) → один из пяти настроений.
// Настроение управляет палитрой города, цветом статус-пилла и пулом реплик жителей.
import type { CountryMetricKey, CountryMetrics, HistoryEntry } from "@moc/shared";

export type CountryMood =
  | "prosperity"
  | "stability"
  | "tension"
  | "crisis"
  | "collapse";

/** Сводит произвольный статус-нарратив к одному из пяти настроений по ключевым словам. */
export function resolveMood(status: string): CountryMood {
  const s = status.toLowerCase();
  if (/коллапс|крах|катастроф|развал/.test(s)) return "collapse";
  if (/кризис/.test(s)) return "crisis";
  if (/напряж|нестабиль|тревож/.test(s)) return "tension";
  if (/процвет|расцвет|подъ[её]м|благополуч/.test(s)) return "prosperity";
  return "stability";
}

export interface MoodTone {
  /** Человекочитаемая короткая метка для пилла (верхним регистром). */
  label: string;
  /** Семантический тон: определяет цвет пилла/акцентов. */
  tone: "good" | "warn" | "bad";
}

const MOOD_TONE: Record<CountryMood, MoodTone> = {
  prosperity: { label: "процветание", tone: "good" },
  stability: { label: "стабильность", tone: "good" },
  tension: { label: "напряжение", tone: "warn" },
  crisis: { label: "кризис", tone: "bad" },
  collapse: { label: "коллапс", tone: "bad" },
};

export function moodTone(mood: CountryMood): MoodTone {
  return MOOD_TONE[mood];
}

/** Палитра воксель-сцены под настроение страны (рассвет ↔ закат ↔ гарь). */
export interface CityPalette {
  /** Цвет тумана/смога. */
  fog: number;
  /** Цвет «солнца» (направленный свет). */
  sun: number;
  /** Интенсивность направленного света. */
  sunIntensity: number;
  /** Верх неба для радиального фона страницы. */
  skyTop: string;
  /** Низ неба. */
  skyBottom: string;
  /** Сколько дымовых труб (0 — чисто). */
  smokeStacks: number;
  /** Множитель плотности жителей/машин (0..1). */
  density: number;
  /** Доля горящих окон. */
  litWindows: number;
  /** Сколько зданий по стране объято пожаром (0 — всё цело). */
  fires: number;
  /** Доля разрушенных/осыпавшихся зданий-руин (0..1). */
  ruins: number;
}

const PALETTES: Record<CountryMood, CityPalette> = {
  prosperity: {
    fog: 0x2a3340,
    sun: 0xffe2a8,
    sunIntensity: 1.45,
    skyTop: "#3a6b8c",
    skyBottom: "#14121b",
    smokeStacks: 0,
    density: 1,
    litWindows: 0.72,
    fires: 0,
    ruins: 0,
  },
  stability: {
    fog: 0x262a34,
    sun: 0xffd28a,
    sunIntensity: 1.35,
    skyTop: "#4a5570",
    skyBottom: "#14121b",
    smokeStacks: 1,
    density: 0.85,
    litWindows: 0.6,
    fires: 0,
    ruins: 0,
  },
  tension: {
    fog: 0x241e26,
    sun: 0xffb766,
    sunIntensity: 1.3,
    skyTop: "#6b4a2e",
    skyBottom: "#14121b",
    smokeStacks: 2,
    density: 0.7,
    litWindows: 0.5,
    // «Напряжение» — стартовое/нейтральное состояние: город тусклый и дымит
    // трубами, но НЕ полыхает. Огонь начинается только с кризиса — как следствие
    // плохих решений, а не фон первого раунда.
    fires: 0,
    ruins: 0,
  },
  crisis: {
    fog: 0x29201d,
    sun: 0xe07a45,
    sunIntensity: 1.1,
    skyTop: "#5a3320",
    skyBottom: "#120f12",
    smokeStacks: 3,
    density: 0.5,
    litWindows: 0.36,
    fires: 3,
    ruins: 0.14,
  },
  collapse: {
    fog: 0x231a18,
    sun: 0xc4502e,
    sunIntensity: 0.85,
    skyTop: "#5a1810",
    skyBottom: "#0d0a0e",
    smokeStacks: 4,
    density: 0.32,
    litWindows: 0.24,
    fires: 6,
    ruins: 0.4,
  },
};

export function cityPalette(mood: CountryMood): CityPalette {
  return PALETTES[mood];
}

/**
 * Насколько горит здание конкретного министерства: 0 — цело и светло,
 * 1 — полыхает. Растёт при низкой репутации (напр. <45 → начинает тлеть,
 * к 0 → полыхает) и/или большом числе проблем (3+ ощутимо, 5+ сильно).
 * Так провал конкретного министра виден пожаром на ЕГО здании.
 */
export function ministryFireLevel(m: {
  reputation: number;
  problemsCount: number;
}): number {
  const rep = Math.max(0, Math.min(100, m.reputation));
  const byRep = rep >= 45 ? 0 : (45 - rep) / 45;
  const byProblems =
    m.problemsCount <= 1 ? 0 : Math.min(1, (m.problemsCount - 1) / 4);
  return Math.max(byRep, byProblems);
}

/**
 * Изменения показателей страны по итогам ПОСЛЕДНЕГО обработанного раунда
 * (запись истории с наибольшим номером). Для стрелок ± на плитках метрик.
 */
export function latestCountryDeltas(
  history: HistoryEntry[],
): Partial<CountryMetrics> {
  let latest: HistoryEntry | undefined;
  for (const h of history) {
    if (!latest || h.roundNumber > latest.roundNumber) latest = h;
  }
  return latest?.countryChanges ?? {};
}

/** Цвет бара показателя страны: высокий — хорошо, низкий — плохо. */
export function metricTone(value: number): "good" | "warn" | "bad" {
  if (value >= 55) return "good";
  if (value < 45) return "bad";
  return "warn";
}

/** Подписи восьми показателей страны для ленты метрик. */
export const COUNTRY_METRIC_LABELS: Record<CountryMetricKey, string> = {
  economy: "Экономика",
  trust: "Доверие",
  quality_of_life: "Качество жизни",
  security: "Безопасность",
  infrastructure: "Инфраструктура",
  ecology: "Экология",
  international: "Внешний мир",
  governance: "Управление",
};
