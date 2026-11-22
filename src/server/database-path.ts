import { resolve } from "node:path";

export function catalogDatabasePath() {
  const configuredPath = process.env.VUZMOST_DB_PATH;
  return configuredPath
    ? resolve(/*turbopackIgnore: true*/ configuredPath)
    : resolve("var/vuzmost.sqlite");
}
