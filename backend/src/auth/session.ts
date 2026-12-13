import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type { NextFunction, Request, Response } from "express";

export type HumanRole = "requester" | "product_manager" | "engineer";
export type ReviewKind = "product_requirement" | "draft_pr";

export type AuthenticatedIdentity = {
  id: string;
  username: string;
  role: HumanRole;
  expiresAt: number;
};

declare global {
  namespace Express {
    interface Request {
      auth?: AuthenticatedIdentity;
    }
  }
}

const roles: HumanRole[] = ["requester", "product_manager", "engineer"];
const sessionLifetimeSeconds = 8 * 60 * 60;
const revokedSessions = new Map<string, number>();

function getSessionSecret(override?: string): string {
  const secret = override ?? process.env.AUTH_SESSION_SECRET;
  if (!secret || Buffer.byteLength(secret, "utf8") < 32) {
    throw new Error("Authentication is not configured. Set AUTH_SESSION_SECRET to at least 32 characters.");
  }
  return secret;
}

function safeEqual(left: string, right: string): boolean {
  const leftHash = createHash("sha256").update(left).digest();
  const rightHash = createHash("sha256").update(right).digest();
  return timingSafeEqual(leftHash, rightHash);
}

export function getConfiguredAccounts() {
  const accounts = [
    {
      role: "requester" as const,
      username: process.env.DEMO_REQUESTER_USERNAME,
      password: process.env.DEMO_REQUESTER_PASSWORD,
    },
    {
      role: "product_manager" as const,
      username: process.env.DEMO_PRODUCT_MANAGER_USERNAME,
      password: process.env.DEMO_PRODUCT_MANAGER_PASSWORD,
    },
    {
      role: "engineer" as const,
      username: process.env.DEMO_ENGINEER_USERNAME,
      password: process.env.DEMO_ENGINEER_PASSWORD,
    },
  ];
  return accounts.filter((account): account is { role: HumanRole; username: string; password: string } =>
    Boolean(account.username?.trim() && account.password && account.password.length >= 12),
  );
}

export function authenticateCredentials(username: string, password: string) {
  const normalized = username.trim();
  return getConfiguredAccounts().find((account) =>
    safeEqual(normalized, account.username) && safeEqual(password, account.password),
  );
}

export function createSessionToken(
  identity: Pick<AuthenticatedIdentity, "id" | "username" | "role">,
  secretOverride?: string,
  now = Date.now(),
): { token: string; expiresAt: number } {
  const secret = getSessionSecret(secretOverride);
  const expiresAt = Math.floor(now / 1000) + sessionLifetimeSeconds;
  const payload = Buffer.from(JSON.stringify({ ...identity, exp: expiresAt })).toString("base64url");
  const signature = createHmac("sha256", secret).update(payload).digest("base64url");
  return { token: payload + "." + signature, expiresAt };
}

export function verifySessionToken(
  token: string,
  secretOverride?: string,
  now = Date.now(),
): AuthenticatedIdentity | null {
  const secret = getSessionSecret(secretOverride);
  try {
    const [payload, signature, extra] = token.split(".");
    if (!payload || !signature || extra) return null;
    const expected = createHmac("sha256", secret).update(payload).digest("base64url");
    if (!safeEqual(signature, expected)) return null;
    if (revokedSessions.has(createHash("sha256").update(token).digest("hex"))) return null;

    const value: unknown = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!value || typeof value !== "object") return null;
    const claims = value as Record<string, unknown>;
    if (
      typeof claims.id !== "string" ||
      typeof claims.username !== "string" ||
      !roles.includes(claims.role as HumanRole) ||
      typeof claims.exp !== "number" ||
      claims.exp <= Math.floor(now / 1000)
    ) return null;

    return {
      id: claims.id,
      username: claims.username,
      role: claims.role as HumanRole,
      expiresAt: claims.exp,
    };
  } catch {
    return null;
  }
}

export function revokeSessionToken(token: string): void {
  const now = Math.floor(Date.now() / 1000);
  for (const [hash, expiresAt] of revokedSessions) {
    if (expiresAt <= now) revokedSessions.delete(hash);
  }
  revokedSessions.set(createHash("sha256").update(token).digest("hex"), now + sessionLifetimeSeconds);
}

export function canReview(identity: AuthenticatedIdentity, kind: ReviewKind): boolean {
  return kind === "draft_pr"
    ? identity.role === "engineer"
    : identity.role === "product_manager";
}

export function requireAuth(request: Request, response: Response, next: NextFunction): void {
  const header = request.header("authorization") ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(header);
  if (!match) {
    response.status(401).json({ error: "Sign in to continue." });
    return;
  }

  let identity: AuthenticatedIdentity | null;
  try {
    identity = verifySessionToken(match[1]);
  } catch {
    response.status(503).json({ error: "Authentication is not configured on the backend." });
    return;
  }
  if (!identity) {
    response.status(401).json({ error: "Your session is invalid or expired. Sign in again." });
    return;
  }
  request.auth = identity;
  next();
}

export const sessionLifetime = sessionLifetimeSeconds;
