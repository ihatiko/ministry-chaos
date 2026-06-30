import type { Request, Response, NextFunction, RequestHandler } from "express";
import type { TokenPayload } from "@moc/shared";
import { verifyToken } from "./jwt.js";

// Расширяем Request: после requireAuth здесь лежит проверенный payload токена
declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: TokenPayload;
    }
  }
}

function extractBearer(header: string | undefined): string | null {
  if (!header) return null;
  const [scheme, token] = header.split(" ");
  if (scheme !== "Bearer" || !token) return null;
  return token;
}

export function requireAuth(secret: string): RequestHandler {
  return (req: Request, res: Response, next: NextFunction): void => {
    const token = extractBearer(req.headers.authorization);
    if (!token) {
      res.status(401).json({ error: "Требуется авторизация" });
      return;
    }
    try {
      req.user = verifyToken(token, secret);
      next();
    } catch {
      res.status(401).json({ error: "Недействительный токен" });
    }
  };
}

export function requireAdmin(): RequestHandler {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (req.user?.role !== "admin") {
      res.status(403).json({ error: "Доступ только для ведущего" });
      return;
    }
    next();
  };
}
