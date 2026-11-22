import { expect, test } from "@playwright/test";

test("главная объясняет назначение и текущую готовность прототипа", async ({ page }) => {
  await page.route("**/api/universities", (route) => route.fulfill({ json: { items: [] } }));
  await page.goto("/");
  await expect(page).toHaveTitle(/ВузМост/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Выберите программы для перевода" })).toBeVisible();
  await expect(page.getByText("Это план пользовательского сценария. Сравнение пока недоступно.", { exact: true })).toBeVisible();
  await expect(page.getByText("Решение о перезачёте принимает принимающий университет.", { exact: false })).toBeVisible();
});
