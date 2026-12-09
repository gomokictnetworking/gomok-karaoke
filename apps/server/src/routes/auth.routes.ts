import { Router } from "express";
import { z } from "zod";
import { authService } from "../services/authService";
import { asyncRoute } from "../middleware/errorHandler";
import { requireAuth, AUTH_COOKIE_NAME } from "../auth/middleware";
import { ValidationError } from "../errors";
import { isProduction } from "../env";

export const authRoutes = Router();

const loginSchema = z.object({ email: z.string().email(), password: z.string().min(1) });

authRoutes.post(
  "/login",
  asyncRoute(async (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) throw new ValidationError("Email and password are required");

    const { token, user } = await authService.login(parsed.data.email, parsed.data.password);
    res.cookie(AUTH_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: isProduction,
      maxAge: 12 * 60 * 60 * 1000,
    });
    res.json({ token, user });
  })
);

authRoutes.post("/logout", (_req, res) => {
  res.clearCookie(AUTH_COOKIE_NAME);
  res.status(204).end();
});

authRoutes.get(
  "/me",
  requireAuth(),
  asyncRoute(async (req, res) => {
    res.json({ auth: req.auth });
  })
);
