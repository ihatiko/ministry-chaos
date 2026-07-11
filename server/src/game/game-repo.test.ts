import { describe, it, expect } from "vitest";
import { makeTestDb } from "../test/helpers.js";
import { getGame, getMinistry, getMinistries } from "./game-repo.js";

describe("game-repo — штатное чтение", () => {
  it("getGame возвращает распарсенное состояние страны", () => {
    const db = makeTestDb();
    const game = getGame(db);
    expect(game.country.name).toBe("Тестляндия");
    expect(typeof game.country.metrics.economy).toBe("number");
    expect(Array.isArray(game.country.problems)).toBe(true);
  });

  it("getMinistry читает state министерства", () => {
    const db = makeTestDb();
    const m = getMinistry(db, "digital");
    expect(m?.name).toBe("Минцифры");
    expect(m?.state.strengths).toContain("сила");
  });
});

describe("game-repo — устойчивость к повреждённой БД (JSON.parse)", () => {
  it("битый JSON в country_metrics → понятная ошибка, а не сырой SyntaxError", () => {
    const db = makeTestDb();
    db.prepare("UPDATE game SET country_metrics = 'НЕ-JSON' WHERE id = 1").run();
    let caught: unknown;
    try {
      getGame(db);
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(Error);
    const msg = (caught as Error).message;
    expect(msg).toMatch(/поврежд|данн/i);
    // Не утекает сырой текст JSON-парсера/значения колонки.
    expect(msg).not.toMatch(/Unexpected token|НЕ-JSON/);
  });

  it("битый JSON в ministries.state → понятная ошибка", () => {
    const db = makeTestDb();
    db.prepare("UPDATE ministries SET state = '{битый' WHERE id = 'digital'").run();
    expect(() => getMinistry(db, "digital")).toThrow(/поврежд|данн/i);
    expect(() => getMinistries(db)).toThrow(/поврежд|данн/i);
  });
});
