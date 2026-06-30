import { describe, it, expect } from "vitest";
import jwt from "jsonwebtoken";
import { signToken, verifyToken } from "./jwt.js";

const SECRET = "test-secret";

describe("jwt", () => {
  it("подписывает и проверяет токен — payload совпадает", () => {
    const token = signToken(
      { sub: "p-digital", role: "minister", name: "Министр цифры", ministryId: "digital" },
      SECRET,
    );
    const payload = verifyToken(token, SECRET);
    expect(payload.sub).toBe("p-digital");
    expect(payload.role).toBe("minister");
    expect(payload.name).toBe("Министр цифры");
    expect(payload.ministryId).toBe("digital");
  });

  it("битый токен бросает", () => {
    expect(() => verifyToken("not-a-real-token", SECRET)).toThrow();
  });

  it("токен, подписанный другим секретом, бросает", () => {
    const token = signToken(
      { sub: "admin", role: "admin", name: "Ведущий", ministryId: null },
      SECRET,
    );
    expect(() => verifyToken(token, "wrong-secret")).toThrow();
  });

  it("валидный payload админа проходит, ministryId === null", () => {
    const token = signToken(
      { sub: "admin", role: "admin", name: "Ведущий", ministryId: null },
      SECRET,
    );
    const payload = verifyToken(token, SECRET);
    expect(payload.role).toBe("admin");
    expect(payload.ministryId).toBeNull();
  });

  it("payload с битой ролью → throw", () => {
    const token = jwt.sign(
      { sub: "x", role: "superuser", name: "Хакер", ministryId: null },
      SECRET,
    );
    expect(() => verifyToken(token, SECRET)).toThrow();
  });

  it("payload без sub → throw", () => {
    const token = jwt.sign({ role: "minister", name: "N", ministryId: "digital" }, SECRET);
    expect(() => verifyToken(token, SECRET)).toThrow();
  });
});
