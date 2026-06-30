import { COUNTRY_METRIC_KEYS, type CountryMetrics } from "@moc/shared";

// Нарративный статус страны (спека 5.2) — детерминированно по среднему 8 показателей
// со штрафом за активные кризисы (проблемы). Это country_status (нарратив), НЕ game.status
// (лайфцикл). Город-визуализация реагирует именно на этот статус.
export function computeCountryStatus(
  metrics: CountryMetrics,
  activeProblemsCount: number,
): string {
  const avg =
    COUNTRY_METRIC_KEYS.reduce((sum, k) => sum + (metrics[k] ?? 0), 0) /
    COUNTRY_METRIC_KEYS.length;
  // Штраф только за проблемы СВЕРХ базового уровня (4 «из коробки» — это фон, не
  // кризис). Так пересчёт без ухудшения не роняет статус на ровном месте.
  const BASE_PROBLEMS = 4;
  const penalty = Math.min(12, Math.max(0, activeProblemsCount - BASE_PROBLEMS) * 2);
  const score = avg - penalty;

  if (score >= 78) return "процветание";
  if (score >= 62) return "стабильность";
  if (score >= 47) return "напряжение";
  if (score >= 33) return "управляемый кризис";
  if (score >= 18) return "системный кризис";
  return "коллапс";
}
