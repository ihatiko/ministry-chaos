import type { ReactNode } from "react";

interface CardProps {
  title?: ReactNode;
  sub?: ReactNode;
  className?: string;
  children: ReactNode;
}

/** Панель дашборда с опциональной шапкой (заголовок + подпись). */
export function Card({ title, sub, className, children }: CardProps) {
  return (
    <section className={className ? `card ${className}` : "card"}>
      {(title || sub) && (
        <div className="card__head">
          {title && <h2 className="card__title">{title}</h2>}
          {sub && <span className="card__sub">{sub}</span>}
        </div>
      )}
      {children}
    </section>
  );
}
