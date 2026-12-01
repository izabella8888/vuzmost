import { expect, test } from "@playwright/test";

test("гостевые страницы помещаются на узких экранах, меню и поиск работают", async ({ page }) => {
  const consoleErrors: string[] = [];
  page.on("pageerror", (error) => consoleErrors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });

  for (const route of ["/", "/universities", "/sources", "/about", "/login"]) {
    await page.goto(route);
    await expect(page.getByRole("main")).toBeVisible();
    for (const width of [320, 375, 390, 430, 768, 1440]) {
      await page.setViewportSize({ width, height: 800 });
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    }
  }

  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Главная навигация" });
  await expect(nav).toBeHidden();
  await page.getByRole("button", { name: "Открыть меню" }).click();
  await expect(nav).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Открыть меню" })).toBeFocused();
  await page.getByRole("button", { name: "Открыть меню" }).click();
  await nav.getByRole("link", { name: "Вузы Москвы" }).click();
  await expect(nav).toBeHidden();

  const search = page.getByRole("searchbox", { name: "Поиск по вузам" });
  const cards = page.getByRole("article");
  for (const query of ["МАИ", "московский авиационный институт"]) {
    await search.fill(query);
    await expect(cards).toHaveCount(1);
    await expect(cards.first()).toContainText("Московский авиационный институт");
  }
  await search.fill("несуществующий университет");
  await expect(page.getByRole("status")).toContainText("Вузы не найдены");
  await page.getByRole("button", { name: "Очистить" }).click();
  await expect(cards).not.toHaveCount(0);

  await cards.last().scrollIntoViewIfNeeded();
  await page.getByRole("link", { name: "Наверх" }).click();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  expect(consoleErrors).toEqual([]);
});
