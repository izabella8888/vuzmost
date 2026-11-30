import { initializeAccountDatabase } from "./account-database";
import { accountDatabasePath } from "../src/server/account/database-path";

try {
  initializeAccountDatabase(accountDatabasePath());
  console.log("База личного кабинета подготовлена. Существующие пользователи сохранены.");
} catch {
  console.error("Не удалось подготовить базу личного кабинета.");
  process.exitCode = 1;
}
