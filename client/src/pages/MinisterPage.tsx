import { useNavigate } from "react-router-dom";
import { useAuth } from "../features/auth/auth-context.js";
import "./StubPage.css";

export function MinisterPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  function handleLogout() {
    logout();
    navigate("/login", { replace: true });
  }

  return (
    <div className="stub">
      <header className="stub__bar">
        <span className="stub__word">
          Министерство <b>хаоса</b>
        </span>
        <span className="stub__spacer" />
        <span className="stub__who">
          {user?.name}
          <button className="stub__out" onClick={handleLogout}>
            выйти
          </button>
        </span>
      </header>
      <main className="stub__body">
        <h1 className="stub__title">Кабинет министра</h1>
        <p className="stub__note">
          Здесь появятся показатели страны, ваше министерство, форма решения,
          история и рейтинг. Экран наполнится на следующих этапах.
        </p>
      </main>
    </div>
  );
}
