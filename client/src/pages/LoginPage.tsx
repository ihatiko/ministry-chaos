import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { ApiError } from "../shared/api/client.js";
import { CreditStamp, LogoMark } from "../shared/ui/index.js";
import { useAuth } from "../features/auth/auth-context.js";
import "./LoginPage.css";

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError("");
    setBusy(true);
    try {
      const user = await login(pin);
      navigate(user.role === "admin" ? "/host" : "/minister", { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Не удалось войти");
      setBusy(false);
    }
  }

  return (
    <div className="login">
      <div className="login__credit-corner">
        <CreditStamp />
      </div>
      <div className="login__card">
        <div className="login__brand">
          <LogoMark size={38} className="login__logo" />
          <span>
            Министерство <b>хаоса</b>
          </span>
        </div>
        <p className="login__sub">Введите PIN, чтобы войти в свою роль.</p>

        <form className="login__form" onSubmit={handleSubmit}>
          <label className="login__label" htmlFor="pin">
            PIN-код
          </label>
          <input
            id="pin"
            className="login__pin"
            type="password"
            inputMode="numeric"
            autoComplete="off"
            autoFocus
            placeholder="••••"
            value={pin}
            onChange={(e) => setPin(e.target.value)}
          />
          <div className="login__error" role="alert">
            {error}
          </div>
          <button className="login__btn" type="submit" disabled={busy || pin.length === 0}>
            {busy ? "Входим…" : "Войти в дело"}
          </button>
        </form>
      </div>
    </div>
  );
}
