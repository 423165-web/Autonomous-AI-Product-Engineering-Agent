import { Router, type Request, type Response } from "express";
import {
  authenticateCredentials,
  createSessionToken,
  getConfiguredAccounts,
  requireAuth,
  revokeSessionToken,
} from "../auth/session";

const router = Router();
const failedAttempts = new Map<string, { count: number; resetAt: number }>();
const maxAttempts = 5;
const lockoutMs = 15 * 60 * 1000;

function getClientKey(request: Request): string {
  return request.ip || request.socket.remoteAddress || "unknown";
}

router.post("/login", (request: Request, response: Response) => {
  const key = getClientKey(request);
  const now = Date.now();
  const attempts = failedAttempts.get(key);
  if (attempts && attempts.resetAt > now && attempts.count >= maxAttempts) {
    response.status(429).json({ error: "Too many sign-in attempts. Try again in 15 minutes." });
    return;
  }

  const body: unknown = request.body;
  const username = body && typeof body === "object" && "username" in body && typeof body.username === "string"
    ? body.username
    : "";
  const password = body && typeof body === "object" && "password" in body && typeof body.password === "string"
    ? body.password
    : "";
  if (!username || !password || username.length > 120 || password.length > 256) {
    response.status(400).json({ error: "Enter your username and password." });
    return;
  }

  try {
    const configuredAccounts = getConfiguredAccounts();
    if (configuredAccounts.length !== 3) {
      response.status(503).json({
        error: "Configure all three role accounts and AUTH_SESSION_SECRET in backend/.env.local.",
      });
      return;
    }
    const account = authenticateCredentials(username, password);
    if (!account) {
      const current = attempts && attempts.resetAt > now ? attempts : { count: 0, resetAt: now + lockoutMs };
      current.count += 1;
      failedAttempts.set(key, current);
      response.status(401).json({ error: "Invalid username or password." });
      return;
    }

    failedAttempts.delete(key);
    const identity = {
      id: account.role + ":" + account.username.toLowerCase(),
      username: account.username,
      role: account.role,
    };
    const session = createSessionToken(identity);
    response.json({
      accessToken: session.token,
      user: { ...identity, expiresAt: session.expiresAt },
    });
  } catch (error) {
    response.status(503).json({
      error: error instanceof Error ? error.message : "Authentication is not configured.",
    });
  }
});

router.get("/me", requireAuth, (request: Request, response: Response) => {
  response.json({ user: request.auth });
});

router.post("/logout", requireAuth, (request: Request, response: Response) => {
  const token = /^Bearer\s+(.+)$/i.exec(request.header("authorization") ?? "")?.[1];
  if (token) revokeSessionToken(token);
  response.json({ ok: true });
});

export default router;
