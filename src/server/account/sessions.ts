import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import type { NextResponse } from "next/server";
import type Database from "better-sqlite3";
import type { AccountUser } from "@/contracts/account-schemas";
import { withAccountDatabase } from "./database";
import { applicationOrigin } from "./request-guard";

export const sessionCookie = "vuzmost_session";
export const sessionLifetime = 7 * 24 * 60 * 60 * 1_000;
const validToken = (token?: string) => Boolean(token && /^[A-Za-z0-9_-]{43}$/.test(token));
function digest(token: string) { return createHash("sha256").update(token).digest("hex"); }
export type UserRecord = { id: string; email_normalized: string; display_name: string; created_at: number };
export function publicUser(row: UserRecord): AccountUser {
  return { id: row.id, name: row.display_name, email: row.email_normalized, createdAt: new Date(row.created_at).toISOString() };
}
export function requestToken(request: Request): string | undefined {
  const values = (request.headers.get("cookie") || "").split(";").map((part) => part.trim());
  const entry = values.find((part) => part.startsWith(`${sessionCookie}=`));
  return entry?.slice(sessionCookie.length + 1);
}
export function userFromToken(token?: string): AccountUser | null {
  if (!validToken(token)) return null;
  return withAccountDatabase((database) => {
    const row = database.prepare(`SELECT u.id, u.email_normalized, u.display_name, u.created_at FROM users u
      JOIN sessions s ON s.user_id = u.id WHERE s.token_hash = ? AND s.expires_at > ?`).get(digest(token!), Date.now()) as UserRecord | undefined;
    return row ? publicUser(row) : null;
  });
}
export async function pageUser() {
  return userFromToken((await cookies()).get(sessionCookie)?.value);
}
export function createSession(userId: string, oldToken?: string, prepare?: (database: Database.Database) => void) {
  const token = randomBytes(32).toString("base64url");
  const now = Date.now();
  withAccountDatabase((database) => database.transaction(() => {
    prepare?.(database);
    database.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(now);
    if (validToken(oldToken)) database.prepare("DELETE FROM sessions WHERE token_hash = ?").run(digest(oldToken!));
    database.prepare("INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)").run(digest(token), userId, now, now + sessionLifetime);
  }).immediate());
  return token;
}
export function revokeSession(token?: string) {
  if (validToken(token)) withAccountDatabase((database) => database.prepare("DELETE FROM sessions WHERE token_hash = ?").run(digest(token!)));
}
export function setSessionCookie(response: NextResponse, request: Request, token: string | null) {
  response.cookies.set(sessionCookie, token || "", {
    httpOnly: true, sameSite: "lax", secure: applicationOrigin(request).startsWith("https:"), path: "/",
    maxAge: token ? sessionLifetime / 1_000 : 0,
  });
}
