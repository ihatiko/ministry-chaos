import "./credit-stamp.css";

/** Авторство — наклонный «штамп» в стиле Досье, ставится в шапку слева. */
export function CreditStamp() {
  return (
    <span className="credit-stamp">
      разработано: Морозов Вячеслав ·{" "}
      <a href="https://t.me/ihatiko" target="_blank" rel="noreferrer">
        @ihatiko
      </a>
    </span>
  );
}
