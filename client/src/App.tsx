import { useEffect, useState } from "react";

export function App() {
  const [status, setStatus] = useState("проверка...");
  useEffect(() => {
    fetch("/api/health")
      .then((r) => r.json())
      .then((d) => setStatus(d.ok ? "сервер на связи" : "ошибка"))
      .catch(() => setStatus("сервер недоступен"));
  }, []);
  return (
    <main style={{ fontFamily: "sans-serif", padding: 24 }}>
      <h1>Министерство хаоса</h1>
      <p>Статус: {status}</p>
    </main>
  );
}
