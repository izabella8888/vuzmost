import plans from "../data/demo-catalog.json";
import { catalogDatabasePath } from "../src/server/database-path";
import { seedCatalog } from "./seed-catalog";

const databasePath = catalogDatabasePath();

try {
  seedCatalog(databasePath, plans);
  console.log(`Демонстрационный каталог загружен в ${databasePath}`);
} catch (error) {
  console.error("Не удалось подготовить каталог.", error);
  process.exitCode = 1;
}
