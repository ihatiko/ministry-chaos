import { useEffect, useState } from "react";

const KEY = "moc_seen_round";

/**
 * Показ полноэкранной заставки при СМЕНЕ раунда, «у всех» без реал-тайма (§22).
 * Клиент помнит последний виденный номер раунда в localStorage; когда при
 * загрузке/обновлении текущий раунд оказывается больше — проигрываем заставку один раз.
 */
export function useRoundTransition(
  currentRound: number,
  gameStatus: string,
): { shownRound: number | null; dismiss: () => void } {
  const [shownRound, setShownRound] = useState<number | null>(null);

  useEffect(() => {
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

  return { shownRound, dismiss: () => setShownRound(null) };
}
