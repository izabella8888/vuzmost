import "server-only";
import Database from "better-sqlite3";
import { accountDatabasePath } from "./database-path";
import { AccountError } from "./errors";

export function withAccountDatabase<T>(operation: (database: Database.Database) => T): T {
  let database: Database.Database | undefined;
  try {
    database = new Database(accountDatabasePath(), { fileMustExist: true, timeout: 3_000 });
    database.pragma("foreign_keys = ON");
    const migration = database.prepare("SELECT MAX(version) AS version FROM account_migrations").get() as { version: number };
    if (migration.version !== 2) throw new AccountError(503, "DATABASE_UNAVAILABLE", "Кабинет временно недоступен. Попробуйте позже.");
    return operation(database);
  } catch (error) {
    if (error instanceof AccountError) throw error;
    if (error instanceof Database.SqliteError && error.code.startsWith("SQLITE_CONSTRAINT")) throw error;
    throw new AccountError(503, "DATABASE_UNAVAILABLE", "Кабинет временно недоступен. Попробуйте позже.");
  } finally { database?.close(); }
}
