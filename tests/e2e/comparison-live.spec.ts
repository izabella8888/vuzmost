import { expect, test, type Page } from "@playwright/test";

async function selectPrograms(page: Page) {
  await page.goto("/");
  await page.locator("#source-university").selectOption("uni-a");
  await page.locator("#source-program").selectOption("program-a");
  await page.locator("#target-university").selectOption("uni-b");
  await page.locator("#target-program").selectOption("program-b");
  await expect(page.getByRole("button", { name: "Сравнить дисциплины" })).toBeEnabled();
}

// Без page.route: настоящий Next.js API читает изолированную SQLite из webServer.
test("весь сценарий через SQLite: ручной ввод, отчёт, изменение данных и пустой список", async ({ page }) => {
  await selectPrograms(page);
  const compare = page.getByRole("button", { name: "Сравнить дисциплины", exact: true });
  await page.getByRole("checkbox", { name: /Математический анализ/ }).check();
  await page.getByLabel("Название дисциплины", { exact: true }).fill("Введение в программирование");
  await expect(compare).toBeDisabled();
  await expect(page.getByText("Предмет в ручном вводе ещё не добавлен.", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Добавить дисциплину", exact: true }).click();
  await compare.click();
  const report = page.getByRole("region", { name: "Результаты сравнения", exact: true });
  await expect(report).toBeVisible();
  await expect(page.getByRole("heading", { name: "Результаты сравнения" })).toBeFocused();
  await expect(report).toContainText("Демонстрационный университет Северный");
  await expect(report).toContainText("Демонстрационный университет Центральный");
  await expect(report).toContainText("Семестры 1–1 включительно");
  await expect(report.getByRole("row")).toHaveCount(4);
  const math = report.getByRole("row").filter({ has: page.getByRole("rowheader", { name: /Математический анализ/ }) });
  await expect(math).toContainText("Возможное совпадение");
  const programming = report.getByRole("row").filter({ has: page.getByRole("rowheader", { name: /Введение в программирование/ }) });
  await expect(programming).toContainText("Требуется проверка");
  await expect(programming).toContainText("часы не указаны");
  await expect(programming).toContainText("темы не указаны");
  await expect(report.getByRole("row").filter({ has: page.getByRole("rowheader", { name: /Дискретные структуры/ }) })).toContainText("Соответствие не найдено");
  await page.getByLabel("Сравнить план по семестр включительно").selectOption("2");
  await expect(report).toHaveCount(0);
  await compare.click();
  await expect(report.getByRole("row")).toHaveCount(7);
  await page.getByRole("button", { name: "Удалить Введение в программирование" }).click();
  await page.getByRole("checkbox", { name: /Математический анализ/ }).uncheck();
  await compare.click();
  await expect(report.getByRole("cell", { name: "Соответствие не найдено", exact: true })).toHaveCount(6);
  await page.locator("#source-university").selectOption("");
  await expect(report).toHaveCount(0);
  await expect(page.locator("#target-program")).toHaveValue("program-b");
});

test("узкий экран: форма помещается, таблица прокручивается внутри отчёта", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await selectPrograms(page);
  await page.getByLabel("Название дисциплины", { exact: true }).fill("Незавершённый ввод");
  await page.getByRole("button", { name: "Очистить ручной ввод" }).click();
  await page.getByRole("button", { name: "Сравнить дисциплины", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Результаты сравнения" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const table = page.getByRole("region", { name: "Таблица соответствий, прокручивается по горизонтали" });
  expect(await table.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(true);
});

test("режим с ИИ без ключа показывает результат SQLite и сообщение о переключении", async ({ page }) => {
  await selectPrograms(page);
  await page.getByRole("checkbox", { name: /Математический анализ/ }).check();
  await page.getByLabel("Режим сравнения").selectOption("hybrid");
  const pending = page.waitForResponse((response) => response.url().endsWith("/api/comparisons"));
  await page.getByRole("button", { name: "Сравнить дисциплины", exact: true }).click();
  const response = await pending;
  expect(response.ok()).toBe(true);
  expect(await response.json()).toMatchObject({ mode: "local_fallback" });
  const report = page.getByRole("region", { name: "Результаты сравнения", exact: true });
  await expect(report).toContainText("Показан результат локального сравнения.");
  await expect(report.getByRole("row")).toHaveCount(4);
});
