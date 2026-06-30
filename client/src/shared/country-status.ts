// Нарративный статус страны (свободный текст от модели) → один из пяти настроений.
// Настроение управляет палитрой города, цветом статус-пилла и пулом реплик жителей.
import type { CountryMetricKey } from "@moc/shared";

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
  },
  collapse: {
    fog: 0x231a18,
    sun: 0xc4502e,
    sunIntensity: 0.85,
    skyTop: "#3f211a",
    skyBottom: "#0d0a0e",
    smokeStacks: 4,
    density: 0.32,
    litWindows: 0.24,
  },
};

export function cityPalette(mood: CountryMood): CityPalette {
  return PALETTES[mood];
}

/** Цвет бара показателя страны: высокий — хорошо, низкий — плохо. */
export function metricTone(value: number): "good" | "warn" | "bad" {
  if (value >= 55) return "good";
  if (value < 45) return "bad";
  return "warn";
}

/** Короткие подписи восьми показателей страны для ленты метрик. */
export const COUNTRY_METRIC_LABELS: Record<CountryMetricKey, string> = {
  economy: "Экономика",
  trust: "Доверие",
  quality_of_life: "Жизнь",
  security: "Безопас.",
  infrastructure: "Инфра",
  ecology: "Экология",
  international: "Мир",
  governance: "Управл.",
};
