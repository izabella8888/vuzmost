import official from "../data/official-catalog.json";
import plans from "../data/demo-catalog.json";
import { catalogDatabasePath } from "../src/server/database-path";
import { seedCatalog } from "./seed-catalog";

const databasePath = catalogDatabasePath();

try {
  seedCatalog(databasePath, plans, process.argv.includes("--official") ? official : []);
  console.log(`Каталог загружен в ${databasePath}`);
} catch (error) {
  console.error("Не удалось подготовить каталог.", error);
  process.exitCode = 1;
}
