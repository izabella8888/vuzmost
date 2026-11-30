import "server-only";
import { createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { after } from "next/server";
import { forgotPasswordSchema, resetPasswordSchema, verifyCodeSchema } from "@/contracts/account-schemas";
import { withAccountDatabase } from "./database";
import { AccountError, accountFailure, accountJson } from "./errors";
import { hashPassword } from "./passwords";
import { badRequest, readAccountJson } from "./request-guard";
import { passwordResetMailer } from "./reset-mail";
import { resetStore, resetUnavailable } from "./reset-store";

function resetDigests(email: string) {
  const secret = process.env.PASSWORD_RESET_SECRET;
  if (!secret || Buffer.byteLength(secret) < 32) throw resetUnavailable();
  return (purpose: string, value = "") => createHmac("sha256", secret)
    .update(JSON.stringify([purpose, email, value])).digest("hex");
}

function findAccount(email: string) {
  return withAccountDatabase((database) => database.prepare("SELECT id, password_hash FROM users WHERE email_normalized = ?")
    .get(email) as { id: string; password_hash: string } | undefined);
}

function secureEqual(expected: string, actual: string) {
  return /^[a-f0-9]{64}$/.test(expected) && timingSafeEqual(Buffer.from(expected, "hex"), Buffer.from(actual, "hex"));
}

function invalidGrant() {
  return new AccountError(400, "INVALID_RESET_TOKEN", "Разрешение на сброс недействительно или истекло. Запросите новый код.");
}

export async function forgotPassword(request: Request) {
  try {
    const parsed = forgotPasswordSchema.safeParse(await readAccountJson(request));
    if (!parsed.success) throw badRequest();
    const { email } = parsed.data;
    const digest = resetDigests(email);
    const send = passwordResetMailer();
    const account = findAccount(email);
    const code = String(randomInt(100_000_000)).padStart(8, "0");
    const binding = account ? digest("password", JSON.stringify([account.id, account.password_hash])) : "";
    const retryAfter = await resetStore(digest("account")).issue(digest("code", code), binding);
    if (retryAfter) throw new AccountError(429, "RATE_LIMITED", "Слишком много запросов. Попробуйте позже.", retryAfter);
    after(async () => {
      if (!account) return;
      try {
        await send(email, code);
      } catch {
        console.error("[password-reset] SMTP delivery failed");
      }
    });
    return accountJson({ ok: true }, 202);
  } catch (error) { return accountFailure(error); }
}

export async function verifyCode(request: Request) {
  try {
    const parsed = verifyCodeSchema.safeParse(await readAccountJson(request));
    if (!parsed.success) throw badRequest();
    const { email, code } = parsed.data;
    const digest = resetDigests(email);
    const resetToken = randomBytes(32).toString("base64url");
    if (!await resetStore(digest("account")).verify(digest("code", code), digest("token", resetToken))) {
      throw new AccountError(400, "INVALID_RESET_CODE", "Код неверный или истёк. Проверьте код или запросите новый.");
    }
    return accountJson({ resetToken });
  } catch (error) { return accountFailure(error); }
}

export async function resetPassword(request: Request) {
  try {
    const parsed = resetPasswordSchema.safeParse(await readAccountJson(request));
    if (!parsed.success) throw badRequest();
    const { email, resetToken, password } = parsed.data;
    const digest = resetDigests(email);
    const store = resetStore(digest("account"));
    const grant = await store.grant();
    if (!grant || !secureEqual(grant.slice(0, 64), digest("token", resetToken))) throw invalidGrant();
    const account = findAccount(email);
    if (!account || !secureEqual(grant.slice(65), digest("password", JSON.stringify([account.id, account.password_hash])))) {
      throw invalidGrant();
    }
    const passwordHash = await hashPassword(password);
    if (!await store.consume(grant)) throw invalidGrant();
    withAccountDatabase((database) => database.transaction(() => {
      const updated = database.prepare("UPDATE users SET password_hash = ? WHERE id = ? AND password_hash = ?")
        .run(passwordHash, account.id, account.password_hash);
      if (!updated.changes) throw invalidGrant();
      database.prepare("DELETE FROM sessions WHERE user_id = ?").run(account.id);
    }).immediate());
    return accountJson({ ok: true });
  } catch (error) { return accountFailure(error); }
}
