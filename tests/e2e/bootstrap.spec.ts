import { expect, test } from "@playwright/test";

test("главная объясняет назначение и текущую готовность прототипа", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle(/ВузМост/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByText("Выбор программ и сравнение пока недоступны.", { exact: false })).toBeVisible();
  await expect(page.getByText("Решение о перезачёте принимает принимающий университет.", { exact: false })).toBeVisible();
});
