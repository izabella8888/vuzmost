import "server-only";
import { createHash } from "node:crypto";
import { withAccountDatabase } from "./database";
import { AccountError } from "./errors";

const windowMs = 15 * 60 * 1_000;
function key(email: string, action: string) { return createHash("sha256").update(`${action}\0${email}`).digest("hex"); }
export function consumeAttempt(email: string, action: "login" | "register") {
  const hash = key(email, action);
  const now = Date.now();
  const blockedUntil = withAccountDatabase((database) => database.transaction(() => {
    database.prepare("DELETE FROM auth_attempts WHERE window_start <= ?").run(now - windowMs);
    const row = database.prepare("SELECT count, window_start FROM auth_attempts WHERE key_hash = ?").get(hash) as { count: number; window_start: number } | undefined;
    if (row && row.count >= 10) return row.window_start + windowMs;
    database.prepare(`INSERT INTO auth_attempts (key_hash, window_start, count) VALUES (?, ?, 1)
      ON CONFLICT(key_hash) DO UPDATE SET count = count + 1`).run(hash, now);
    return null;
  }).immediate());
  if (blockedUntil) throw new AccountError(429, "RATE_LIMITED", "Слишком много попыток. Попробуйте позже.", Math.max(1, Math.ceil((blockedUntil - now) / 1_000)));
}
export function clearAttempts(email: string) {
  withAccountDatabase((database) => database.prepare("DELETE FROM auth_attempts WHERE key_hash = ?").run(key(email, "login")));
}
