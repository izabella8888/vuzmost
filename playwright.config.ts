import { defineConfig, devices } from "@playwright/test";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Отдельные порт и база: тесты не используют запущенный вручную проект и его данные.
const databasePath = join(tmpdir(), `vuzmost-e2e-${process.pid}.sqlite`);

export default defineConfig({
  testDir: "./tests/e2e",
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  use: {
    baseURL: "http://127.0.0.1:3010",
    trace: "retain-on-failure",
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
    launchOptions: { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH || undefined },
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: "node --import tsx scripts/setup.ts && npm run setup:account && npm run build && npm run start -- --hostname 127.0.0.1 --port 3010",
    env: { VUZMOST_DB_PATH: databasePath, VUZMOST_ACCOUNT_DB_PATH: join(tmpdir(), `vuzmost-e2e-accounts-${process.pid}.sqlite`), GIGACHAT_CREDENTIALS: "" },
    url: "http://127.0.0.1:3010",
    reuseExistingServer: false,
    timeout: 120000,
  },
});
