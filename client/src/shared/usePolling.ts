import { useEffect, useRef } from "react";

/**
 * Периодически вызывает callback — «тихий» опрос состояния игры. Реактивность
 * без сокетов (§22 ТЗ запрещает WebSocket/real-time): клиент сам перезапрашивает
 * состояние, и смена раунда/показателей подхватывается без ручного обновления.
 *
 * Первичную загрузку делает сам компонент — здесь только периодический тик.
 * На скрытой вкладке не опрашиваем (экономим запросы), а при возврате на вкладку
 * дёргаем сразу, чтобы мгновенно догнать пропущенное.
 */
export function usePolling(callback: () => void, intervalMs = 5000): void {
  const cbRef = useRef(callback);
  cbRef.current = callback;

  useEffect(() => {
    const tick = () => {
      if (!document.hidden) cbRef.current();
    };
    const id = window.setInterval(tick, intervalMs);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [intervalMs]);
}
