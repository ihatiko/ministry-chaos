import { describe, it, expect, vi } from "vitest";
import type { Request, Response, NextFunction } from "express";
import { requireAuth, requireAdmin } from "./middleware.js";
import { signToken } from "./jwt.js";

const SECRET = "test-secret";

function mockRes(): Response {
  const res = {} as Response;
  res.status = vi.fn().mockReturnValue(res);
  res.json = vi.fn().mockReturnValue(res);
  return res;
}

describe("requireAuth", () => {
  it("401 при отсутствии заголовка Authorization", () => {
    const req = { headers: {} } as Request;
    const res = mockRes();
    const next = vi.fn() as NextFunction;
    requireAuth(SECRET)(req, res, next);
    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  it("401 при битом токене", () => {
    const req = { headers: { authorization: "Bearer garbage" } } as Request;
    const res = mockRes();
    const next = vi.fn() as NextFunction;
    requireAuth(SECRET)(req, res, next);
    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  it("кладёт req.user и зовёт next при валидном токене", () => {
    const token = signToken(
      { sub: "admin", role: "admin", name: "Ведущий", ministryId: null },
      SECRET,
    );
    const req = { headers: { authorization: `Bearer ${token}` } } as Request;
    const res = mockRes();
    const next = vi.fn() as NextFunction;
    requireAuth(SECRET)(req, res, next);
    expect(next).toHaveBeenCalledOnce();
    expect(req.user?.sub).toBe("admin");
  });
});

describe("requireAdmin", () => {
  it("403 для министра", () => {
    const req = { user: { sub: "p-digital", role: "minister", name: "М", ministryId: "digital" } } as Request;
    const res = mockRes();
    const next = vi.fn() as NextFunction;
    requireAdmin()(req, res, next);
    expect(res.status).toHaveBeenCalledWith(403);
    expect(next).not.toHaveBeenCalled();
  });

  it("пропускает админа", () => {
    const req = { user: { sub: "admin", role: "admin", name: "Ведущий", ministryId: null } } as Request;
    const res = mockRes();
    const next = vi.fn() as NextFunction;
    requireAdmin()(req, res, next);
    expect(next).toHaveBeenCalledOnce();
  });
});
