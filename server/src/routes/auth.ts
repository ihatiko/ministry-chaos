import { Router } from "express";
import type Database from "better-sqlite3";
import type { AuthUser, User } from "@moc/shared";
import type { AppConfig } from "../config.js";
import { signToken } from "../auth/jwt.js";
import { requireAuth } from "../auth/middleware.js";
import { findUserByPin, getUserById } from "../auth/users-repo.js";

// Снимаем PIN: наружу пользователь уходит без секрета
function toAuthUser(user: User): AuthUser {
  const { pin: _pin, ...rest } = user;
  return rest;
}

export function createAuthRouter(db: Database.Database, config: AppConfig): Router {
  const router = Router();

  router.post("/login", (req, res) => {
    const pin = typeof req.body?.pin === "string" ? req.body.pin : "";
    const user = findUserByPin(db, pin);
    if (!user) {
      res.status(401).json({ error: "Неверный PIN" });
      return;
    }
    const token = signToken(
      { sub: user.id, role: user.role, name: user.name, ministryId: user.ministryId },
      config.jwtSecret,
    );
    res.json({ token, user: toAuthUser(user) });
  });

  router.get("/me", requireAuth(config.jwtSecret), (req, res) => {
    const user = getUserById(db, req.user!.sub);
    if (!user) {
      res.status(401).json({ error: "Пользователь не найден" });
      return;
    }
    res.json({ user: toAuthUser(user) });
  });

  router.post("/logout", (_req, res) => {
    // Stateless JWT: сервер ничего не хранит, клиент сам удаляет токен
    res.status(204).end();
  });

  return router;
}
