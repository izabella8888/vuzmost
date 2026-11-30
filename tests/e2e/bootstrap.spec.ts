import { expect } from "@playwright/test";
import { test } from "./signed-in";

test("главная объясняет назначение и текущую готовность прототипа", async ({ page }) => {
  await page.route("**/api/universities", (route) => route.fulfill({ json: { items: [] } }));
  await page.goto("/");
  await expect(page).toHaveTitle(/ВузМост/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.getByRole("link", { name: "Построить мой маршрут ↗", exact: true }).click();
  await expect(page).toHaveURL(/\/compare$/);
  await expect(page.getByRole("heading", { name: "Выберите программы для перевода" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Главная навигация" }).getByRole("link", { name: "Сравнение", exact: true })).toHaveAttribute("aria-current", "page");
});
