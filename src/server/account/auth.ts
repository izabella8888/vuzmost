import "server-only";
import { randomUUID } from "node:crypto";
import Database from "better-sqlite3";
import { invalidEmailMessage, loginSchema, registerSchema, logoutSchema, registrationEmailDomainMessage } from "@/contracts/account-schemas";
import { withAccountDatabase } from "./database";
import { AccountError, accountFailure, accountJson } from "./errors";
import { badRequest, readAccountJson } from "./request-guard";
import { hashPassword, verifyPassword } from "./passwords";
import { consumeAttempt, clearAttempts } from "./rate-limit";
import { createSession, publicUser, requestToken, revokeSession, setSessionCookie, userFromToken, type UserRecord } from "./sessions";

export async function register(request: Request) {
  try {
    const parsed = registerSchema.safeParse(await readAccountJson(request));
    if (!parsed.success) {
      const emailIssue = parsed.error.issues.find((issue) => issue.path[0] === "email");
      if (emailIssue?.message === registrationEmailDomainMessage) {
        throw new AccountError(400, "EMAIL_DOMAIN_NOT_ALLOWED", registrationEmailDomainMessage);
      }
      throw badRequest(emailIssue ? invalidEmailMessage : undefined);
    }
    const { name, email, password } = parsed.data;
    consumeAttempt(email, "register");
    const passwordHash = await hashPassword(password);
    const user: UserRecord = { id: `usr-${randomUUID()}`, email_normalized: email, display_name: name, created_at: Date.now() };
    let token: string;
    try {
      token = createSession(user.id, requestToken(request), (database) => {
        database.prepare(`INSERT INTO users (id, email_normalized, display_name, password_hash, created_at)
          VALUES (?, ?, ?, ?, ?)`).run(user.id, email, name, passwordHash, user.created_at);
      });
    } catch (error) {
      if (error instanceof Database.SqliteError && error.code === "SQLITE_CONSTRAINT_UNIQUE") {
        throw new AccountError(409, "EMAIL_IN_USE", "Этот email уже зарегистрирован. Попробуйте войти.");
      }
      throw error;
    }
    const response = accountJson({ user: publicUser(user) }, 201);
    setSessionCookie(response, request, token);
    return response;
  } catch (error) { return accountFailure(error); }
}
export async function login(request: Request) {
  try {
    const parsed = loginSchema.safeParse(await readAccountJson(request));
    if (!parsed.success) throw badRequest(parsed.error.issues.some((issue) => issue.path[0] === "email") ? invalidEmailMessage : undefined);
    const { email, password } = parsed.data;
    consumeAttempt(email, "login");
    const user = withAccountDatabase((database) => database.prepare("SELECT id, email_normalized, display_name, password_hash, created_at FROM users WHERE email_normalized = ?").get(email) as (UserRecord & { password_hash: string }) | undefined);
    if (!(await verifyPassword(password, user?.password_hash)) || !user) {
      throw new AccountError(401, "INVALID_CREDENTIALS", "Неверный email или пароль.");
    }
    clearAttempts(email);
    const token = createSession(user.id, requestToken(request), (database) => {
      const current = database.prepare("SELECT 1 FROM users WHERE id = ? AND password_hash = ?")
        .get(user.id, user.password_hash);
      if (!current) throw new AccountError(401, "INVALID_CREDENTIALS", "Неверный email или пароль.");
    });
    const response = accountJson({ user: publicUser(user) });
    setSessionCookie(response, request, token);
    return response;
  } catch (error) { return accountFailure(error); }
}
export async function logout(request: Request) {
  try {
    if (!logoutSchema.safeParse(await readAccountJson(request)).success) throw badRequest();
    revokeSession(requestToken(request));
    const response = accountJson({ ok: true });
    setSessionCookie(response, request, null);
    return response;
  } catch (error) { return accountFailure(error); }
}
export function me(request: Request) {
  try {
    if (new URL(request.url).search) throw badRequest();
    return accountJson({ user: userFromToken(requestToken(request)) });
  } catch (error) { return accountFailure(error); }
}
