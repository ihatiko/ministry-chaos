import jwt from "jsonwebtoken";
import type { TokenPayload } from "@moc/shared";

const EXPIRES_IN = "7d";
// Пиннинг алгоритма: подписываем и проверяем строго HS256. Иначе теоретически
// возможна путаница алгоритмов (alg-confusion) — защита в глубину (OWASP).
const ALG = "HS256" as const;

export function signToken(payload: TokenPayload, secret: string): string {
  return jwt.sign(payload, secret, { expiresIn: EXPIRES_IN, algorithm: ALG });
}

export function verifyToken(token: string, secret: string): TokenPayload {
  const decoded = jwt.verify(token, secret, { algorithms: [ALG] });
  if (typeof decoded === "string") {
    throw new Error("Неверный формат токена");
  }
  const { sub, role, name, ministryId } = decoded;
  if (typeof sub !== "string" || sub.length === 0) {
    throw new Error("Неверный токен: sub");
  }
  if (role !== "admin" && role !== "minister") {
    throw new Error("Неверный токен: role");
  }
  if (typeof name !== "string" || name.length === 0) {
    throw new Error("Неверный токен: name");
  }
  if (ministryId !== null && ministryId !== undefined && typeof ministryId !== "string") {
    throw new Error("Неверный токен: ministryId");
  }
  return { sub, role, name, ministryId: ministryId ?? null };
}
