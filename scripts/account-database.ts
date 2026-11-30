import { mkdirSync, readFileSync } from "node:fs";
import { dirname } from "node:path";
import Database from "better-sqlite3";

export function initializeAccountDatabase(path: string) {
  mkdirSync(dirname(path), { recursive: true });
  const database = new Database(path);
  try {
    database.pragma("foreign_keys = ON");
    database.pragma("journal_mode = WAL");
    database.transaction(() => {
      database.exec("CREATE TABLE IF NOT EXISTS account_migrations (version INTEGER PRIMARY KEY, applied_at INTEGER NOT NULL) STRICT");
      const migrations = ["001-auth.sql", "002-comparisons.sql"];
      const versions = new Set((database.prepare("SELECT version FROM account_migrations").all() as { version: number }[]).map(({ version }) => version));
      if ([...versions].some((version) => version < 1 || version > migrations.length)) {
        throw new Error("Неподдерживаемая версия базы кабинета.");
      }
      const record = database.prepare("INSERT INTO account_migrations (version, applied_at) VALUES (?, ?)");
      for (const [index, filename] of migrations.entries()) {
        const version = index + 1;
        if (versions.has(version)) continue;
        database.exec(readFileSync(new URL(`../db/account/${filename}`, import.meta.url), "utf8"));
        record.run(version, Date.now());
      }
    }).immediate();
  } finally { database.close(); }
}
