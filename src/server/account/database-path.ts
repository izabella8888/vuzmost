import { resolve } from "node:path";

export function accountDatabasePath() {
  const configured = process.env.VUZMOST_ACCOUNT_DB_PATH;
  return configured ? resolve(/*turbopackIgnore: true*/ configured) : resolve("var/accounts.sqlite");
}
