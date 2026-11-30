import { NextRequest } from "next/server";
import { proxy } from "../../src/proxy";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";
import { initializeAccountDatabase } from "../../scripts/account-database";
import { POST as register } from "../../src/app/api/auth/register/route";
import { POST as login } from "../../src/app/api/auth/login/route";
import { POST as logout } from "../../src/app/api/auth/logout/route";
import { GET as me } from "../../src/app/api/auth/me/route";
import { forgotPasswordSchema, registerSchema } from "../../src/contracts/account-schemas";
import { sessionLifetime } from "../../src/server/account/sessions";

vi.mock("server-only", () => ({}));
const origin = "http://127.0.0.1:3000";
const password = "A long test passphrase 2026";
let folder: string;
let databasePath: string;
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "vuzmost-auth-"));
  databasePath = join(folder, "accounts.sqlite");
  vi.stubEnv("VUZMOST_ACCOUNT_DB_PATH", databasePath);
  vi.stubEnv("VUZMOST_APP_ORIGIN", origin);
  initializeAccountDatabase(databasePath);
});
afterEach(() => { vi.unstubAllEnvs(); rmSync(folder, { recursive: true, force: true }); });

function request(action: string, body: unknown, cookie?: string, headers: Record<string, string> = {}) {
  return new Request(`${origin}/api/auth/${action}`, {
    method: "POST", headers: { "Content-Type": "application/json", Origin: origin, ...(cookie ? { Cookie: cookie } : {}), ...headers },
    body: JSON.stringify(body),
  });
}
const registration = (email = "katya@gmail.com", name = "Катя") => ({ name, email, password });
function cookie(response: Response) { return response.headers.get("set-cookie")!.split(";")[0]; }
const readMe = (value?: string) => me(new Request(`${origin}/api/auth/me`, { headers: value ? { Cookie: value } : {} }));
function sql<T>(operation: (db: Database.Database) => T) {
  const db = new Database(databasePath);
  try { return operation(db); } finally { db.close(); }
}

describe("Авторизация кабинета", () => {
  it("закрывает страницы и API до регистрации и после выхода", async () => {
    const visit = (path: string, value?: string) => proxy(new NextRequest(origin + path, {
      headers: value ? { Cookie: value } : {},
    }));
    vi.stubEnv("VUZMOST_APP_ORIGIN", "");
    const guest = proxy(new NextRequest("http://localhost:3018/compare", {
      headers: { Host: "127.0.0.1:3018" },
    }));
    expect(guest.status).toBe(307);
    expect(guest.headers.get("location")).toBe("http://127.0.0.1:3018/login");
    expect(visit("/api/comparisons").status).toBe(401);

    const value = cookie(await register(request("register", registration())));
    expect(visit("/compare", value).headers.get("location")).toBeNull();
    expect(visit("/api/comparisons", value).status).toBe(200);

    await logout(request("logout", {}, value));
    expect(visit("/api/comparisons", value).status).toBe(401);
  });
  it("сохраняет выбранный вуз при переходе к входу только для вуза из каталога", () => {
    const loginLocation = (query: string) => proxy(
      new NextRequest(`${origin}/compare?targetUniversity=${query}`),
    ).headers.get("location");

    expect(loginLocation("bmstu")).toBe(`${origin}/login?targetUniversity=bmstu`);
    expect(loginLocation(encodeURIComponent("https://example.com"))).toBe(`${origin}/login`);
  });

  it("нормализует email, хеширует пароль и токен и возвращает только публичные данные", async () => {
    const response = await register(request("register", registration(" KATYA@GMAIL.COM ")));
    expect(response.status).toBe(201);
    const body = await response.json();
    expect(body.user).toMatchObject({ name: "Катя", email: "katya@gmail.com" });
    expect(Object.keys(body.user).sort()).toEqual(["createdAt", "email", "id", "name"]);
    const header = response.headers.get("set-cookie")!;
    expect(header).toContain("HttpOnly"); expect(header).toContain("SameSite=lax"); expect(header).toContain("Path=/");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await readMe(cookie(response)).json()).toEqual(body);
    const stored = sql((db) => db.prepare("SELECT password_hash FROM users").get()) as { password_hash: string };
    expect(stored.password_hash).toMatch(/^scrypt-v1\$32768\$8\$3\$/);
    expect(stored.password_hash).not.toContain(password);
    const session = sql((db) => db.prepare("SELECT token_hash, created_at, expires_at FROM sessions").get()) as { token_hash: string; created_at: number; expires_at: number };
    expect(cookie(response)).not.toContain(session.token_hash);
    expect(session.expires_at - session.created_at).toBe(sessionLifetime);
  });
  it("повторный setup сохраняет пользователя и действующую сессию", async () => {
    const response = await register(request("register", registration()));
    initializeAccountDatabase(databasePath);
    expect((await readMe(cookie(response)).json()).user.email).toBe("katya@gmail.com");
  });
  it("откатывает создание пользователя, если не удалось записать сессию", async () => {
    sql((db) => db.exec("CREATE TRIGGER fail_session BEFORE INSERT ON sessions BEGIN SELECT RAISE(ABORT, 'test failure'); END"));
    const response = await register(request("register", registration()));
    expect(response.status).toBe(500);
    expect(sql((db) => (db.prepare("SELECT COUNT(*) AS n FROM users").get() as { n: number }).n)).toBe(0);
  });
  it("отклоняет повторный email, короткий пароль, пустое имя и лишние поля", async () => {
    await register(request("register", registration()));
    expect((await register(request("register", registration("KATYA@gmail.com")))).status).toBe(409);
    for (const body of [{ ...registration(), password: "short" }, { ...registration(), name: " " }, { ...registration(), userId: "other" }]) {
      expect((await register(request("register", body))).status).toBe(400);
    }
  });
  it("принимает домены трёх почтовых сервисов и отклоняет посторонние и похожие домены", async () => {
    for (const domain of ["yandex.ru", "ya.ru", "yandex.com", "yandex.by", "yandex.kz", "mail.ru", "inbox.ru", "list.ru", "bk.ru", "internet.ru", "gmail.com", "googlemail.com"]) {
      expect(registerSchema.safeParse(registration(`katya@${domain}`)).success).toBe(true);
    }
    for (const email of ["katya@example.com", "katya@gmail.com.example.org", "katya@sub.mail.ru", "katya@fakeyandex.ru"]) {
      const rejected = await register(request("register", registration(email)));
      expect(rejected.status).toBe(400);
      expect(await rejected.json()).toMatchObject({ error: { code: "EMAIL_DOMAIN_NOT_ALLOWED" } });
    }
    expect((await register(request("register", registration("katya@yandex.ru")))).status).toBe(201);
    expect((await register(request("register", registration("katya@inbox.ru")))).status).toBe(201);
  });
  it("отличает ошибку формата от неподдерживаемого домена", async () => {
    const invalid = ["student@gmail", "student..name@gmail.com", "student@school-.ru",
      `${"a".repeat(65)}@gmail.com`, `student@${"a".repeat(64)}.ru`];
    for (const address of invalid) {
      const response = await register(request("register", registration(address)));
      expect(response.status, address).toBe(400);
      expect(await response.json()).toMatchObject({ error: { code: "BAD_REQUEST", message: expect.stringContaining("name@gmail.com") } });
    }
    expect(sql((db) => db.prepare("SELECT COUNT(*) AS n FROM users").get())).toEqual({ n: 0 });
    const accepted = await register(request("register", registration(" Student.Name+VUZ@Gmail.com ")));
    expect(accepted.status).toBe(201);
    expect((await accepted.json()).user.email).toBe("student.name+vuz@gmail.com");
  });
  it("сохраняет вход и принимает адрес при восстановлении для старого аккаунта вне списка", async () => {
    const created = await register(request("register", registration()));
    expect(created.status).toBe(201);
    const email = `${"a".repeat(65)}@example.com`;
    sql((db) => db.prepare("UPDATE users SET email_normalized = ?").run(email));
    expect((await login(request("login", { email, password }))).status).toBe(200);
    expect(forgotPasswordSchema.safeParse({ email }).success).toBe(true);
  });
  it("заменяет старую сессию при входе и сохраняет новую между запросами", async () => {
    const registered = await register(request("register", registration()));
    const old = cookie(registered);
    const response = await login(request("login", { email: "KATYA@GMAIL.COM", password }, old));
    expect(response.status).toBe(200); expect(cookie(response)).not.toBe(old);
    expect(await readMe(old).json()).toEqual({ user: null });
    expect((await readMe(cookie(response)).json()).user.email).toBe("katya@gmail.com");
  });
  it("отвечает одинаково на неизвестный email и неверный пароль", async () => {
    await register(request("register", registration()));
    const wrong = await login(request("login", { email: "katya@gmail.com", password: "wrong" }));
    const absent = await login(request("login", { email: "absent@gmail.com", password: "wrong" }));
    expect(wrong.status).toBe(401); expect(absent.status).toBe(401);
    expect(await wrong.json()).toEqual(await absent.json());
    expect(wrong.headers.get("set-cookie")).toBeNull();
  });
  it("отзывает сессию при выходе и позволяет выйти повторно", async () => {
    const registered = await register(request("register", registration()));
    const value = cookie(registered);
    const response = await logout(request("logout", {}, value));
    expect(response.status).toBe(200); expect(response.headers.get("set-cookie")).toContain("Max-Age=0");
    expect(await readMe(value).json()).toEqual({ user: null });
    expect((await logout(request("logout", {}, value))).status).toBe(200);
    expect((await logout(request("logout", {}))).status).toBe(200);
  });
  it("не принимает поддельную или истёкшую сессию", async () => {
    const response = await register(request("register", registration()));
    expect(await readMe("vuzmost_session=forged").json()).toEqual({ user: null });
    sql((db) => db.prepare("UPDATE sessions SET expires_at = ?").run(Date.now() - 1));
    expect(await readMe(cookie(response)).json()).toEqual({ user: null });
  });
  it("разделяет пользователей и не отзывает чужую сессию при выходе", async () => {
    const first = await register(request("register", registration()));
    const second = await register(request("register", registration("other@gmail.com", "Оля")));
    expect((await readMe(cookie(first)).json()).user.name).toBe("Катя");
    expect((await readMe(cookie(second)).json()).user.name).toBe("Оля");
    await logout(request("logout", {}, cookie(first)));
    expect((await readMe(cookie(second)).json()).user.name).toBe("Оля");
  });
  it("проверяет Origin на регистрации, входе и выходе до изменения данных", async () => {
    for (const value of ["https://other.example", "null", ""]) {
      expect((await register(request("register", registration(), undefined, { Origin: value }))).status).toBe(403);
      expect((await login(request("login", { email: "katya@gmail.com", password }, undefined, { Origin: value }))).status).toBe(403);
    }
    const response = await register(request("register", registration()));
    expect((await logout(request("logout", {}, cookie(response), { Origin: "https://other.example" }))).status).toBe(403);
    expect((await readMe(cookie(response)).json()).user.email).toBe("katya@gmail.com");
  });
  it("проверяет JSON и размер запроса без доверия Content-Length", async () => {
    expect((await register(request("register", registration(), undefined, { "Content-Type": "text/plain" }))).status).toBe(415);
    expect((await register(request("register", { large: "a".repeat(17_000) }))).status).toBe(413);
    const malformed = new Request(`${origin}/api/auth/register`, { method: "POST", headers: { Origin: origin, "Content-Type": "application/json" }, body: "{" });
    expect((await register(malformed)).status).toBe(400);
  });
  it("ограничивает повторные попытки входа и сообщает срок повтора", async () => {
    for (let i = 0; i < 10; i++) expect((await login(request("login", { email: "absent@gmail.com", password: "wrong" }))).status).toBe(401);
    const response = await login(request("login", { email: "absent@gmail.com", password: "wrong" }));
    expect(response.status).toBe(429); expect(Number(response.headers.get("retry-after"))).toBeGreaterThan(0);
  });
  it("учитывает локальный Host при внутреннем localhost URL Next.js", async () => {
    vi.stubEnv("VUZMOST_APP_ORIGIN", "");
    const localRequest = (host: string, browserOrigin: string) => new Request("http://localhost:3000/api/auth/register", {
      method: "POST", headers: { Host: host, Origin: browserOrigin, "Content-Type": "application/json" },
      body: JSON.stringify(registration()),
    });
    expect((await register(localRequest("evil.example", "http://evil.example"))).status).toBe(503);
    expect((await register(localRequest("127.0.0.1:3000", "http://localhost:3000"))).status).toBe(403);
    expect((await register(localRequest("127.0.0.1:3000", origin))).status).toBe(201);
  });
  it("устанавливает Secure для настроенного HTTPS origin", async () => {
    vi.stubEnv("VUZMOST_APP_ORIGIN", "https://vuzmost.example");
    const response = await register(request("register", registration(), undefined, { Origin: "https://vuzmost.example" }));
    expect(response.status).toBe(201); expect(response.headers.get("set-cookie")).toContain("Secure");
  });
  it("сообщает о недоступной базе, не создавая её молча", async () => {
    vi.stubEnv("VUZMOST_ACCOUNT_DB_PATH", join(folder, "missing.sqlite"));
    const response = await register(request("register", registration()));
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ error: { code: "DATABASE_UNAVAILABLE" } });
    expect(await readMe().json()).toEqual({ user: null });
  });
});
