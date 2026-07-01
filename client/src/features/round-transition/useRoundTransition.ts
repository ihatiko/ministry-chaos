import { useCallback, useEffect, useState } from "react";

const KEY = "moc_seen_round";

/**
 * Показ полноэкранной заставки при СМЕНЕ раунда, «у всех» без реал-тайма (§22).
 * Клиент помнит последний виденный номер раунда в localStorage; когда при
 * загрузке/обновлении текущий раунд оказывается больше — проигрываем заставку один раз.
 */
export function useRoundTransition(
  currentRound: number,
  // undefined = состояние ещё не загружено (game === null): ничего не делаем,
  // чтобы не спутать загрузку с настоящей фазой настройки и не стереть seen.
  gameStatus: string | undefined,
): { shownRound: number | null; dismiss: () => void } {
  const [shownRound, setShownRound] = useState<number | null>(null);

  useEffect(() => {
    if (!gameStatus) return;
    // В фазе настройки (в т.ч. после «Сбросить игру») забываем виденные раунды,
    // чтобы у новой партии снова проигрывались заставки «Раунд 1..N».
    if (gameStatus === "setup") {
      try {
        localStorage.setItem(KEY, "0");
      } catch {
        /* приватный режим — не критично */
      }
      return;
    }
    if (gameStatus !== "in_progress" || currentRound < 1) return;
    let seen = 0;
    try {
      seen = Number(localStorage.getItem(KEY) ?? "0") || 0;
    } catch {
      seen = 0;
    }
    if (currentRound > seen) {
      setShownRound(currentRound);
      try {
        localStorage.setItem(KEY, String(currentRound));
      } catch {
        /* приватный режим — не критично */
      }
    }
  }, [currentRound, gameStatus]);

  // Стабильная ссылка: иначе таймер авто-скрытия в RoundTransition сбрасывается
  // на каждом тике опроса (ре-рендер) и заставка не уходит сама.
  const dismiss = useCallback(() => setShownRound(null), []);

  return { shownRound, dismiss };
}
