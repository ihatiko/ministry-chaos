import "./round-transition.css";

/**
 * Полноэкранный оверлей «Подведение итогов раунда N» — виден, пока раунд
 * обрабатывается игровым мастером (status='processing'). В отличие от заставки
 * смены раунда, НЕ скрывается по клику/таймеру: держится, пока идёт обработка.
 */
export function RoundProcessing({ round }: { round: number }) {
  return (
    <div
      className="rp"
      role="status"
      aria-live="polite"
      aria-label={`Подведение итогов раунда ${round}`}
    >
      <div className="rp__card">
        <div className="rp__lab">Подведение итогов</div>
        <div className="rp__round">Раунд {round}</div>
        <div className="rp__dots" aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
        <div className="rp__hint">Игровой мастер оценивает решения…</div>
      </div>
    </div>
  );
}
