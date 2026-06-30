import jwt from "jsonwebtoken";
import type { TokenPayload } from "@moc/shared";

const EXPIRES_IN = "7d";

export function signToken(payload: TokenPayload, secret: string): string {
  return jwt.sign(payload, secret, { expiresIn: EXPIRES_IN });
}

export function verifyToken(token: string, secret: string): TokenPayload {
  const decoded = jwt.verify(token, secret);
  if (typeof decoded === "string") {
    throw new Error("Неверный формат токена");
  }
  return {
    sub: String(decoded.sub),
    role: decoded.role,
    name: decoded.name,
    ministryId: decoded.ministryId ?? null,
  };
}
