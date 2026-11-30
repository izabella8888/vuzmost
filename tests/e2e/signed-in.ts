import { expect, test as base } from "@playwright/test";
import { randomUUID } from "node:crypto";

export const test = base.extend({
  page: async ({ page, baseURL }, runTest) => {
    if (!baseURL) throw new Error("Для браузерных тестов нужен baseURL.");
    const response = await page.request.post("/api/auth/register", {
      headers: { Origin: new URL(baseURL).origin },
      data: {
        name: "Тестовый студент",
        email: `${randomUUID()}@example.com`,
        password: "Тестовая фраза для входа",
      },
    });
    expect(response.status()).toBe(201);
    await runTest(page);
  },
});
