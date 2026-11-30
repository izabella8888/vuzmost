import { expect, type Page } from "@playwright/test";
import { test } from "./signed-in";

async function selectPrograms(page: Page) {
  await page.goto("/compare");
  await page.locator("#source-university").selectOption("uni-a");
  await page.locator("#source-program").selectOption("program-a");
  await page.locator("#target-university").selectOption("uni-b");
  await page.locator("#target-program").selectOption("program-b");
  await page.getByRole("button", { name: "Выбрать период" }).click();
  await page.getByRole("button", { name: "К дисциплинам" }).click();
}

// Без page.route: настоящий Next.js API читает изолированную SQLite из webServer.
test("весь сценарий через SQLite: ручной ввод, отчёт, изменение данных и пустой список", async ({ page }) => {
  await selectPrograms(page);
  const compare = page.getByRole("button", { name: "Сравнить дисциплины", exact: true });
  await page.getByRole("checkbox", { name: /Математический анализ/ }).check();
  await page.getByText("Добавить предмет вручную", { exact: true }).click();
  await page.getByLabel("Название дисциплины", { exact: true }).fill("Введение в программирование");
  await expect(page.getByRole("button", { name: "К расчёту" })).toBeDisabled();
  await expect(page.getByText("Предмет в ручном вводе ещё не добавлен.", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Добавить дисциплину", exact: true }).click();
  await page.getByRole("button", { name: "К расчёту" }).click();
  await compare.click();
  const report = page.getByRole("region", { name: "Результаты сравнения", exact: true });
  await expect(report).toBeVisible();
  await expect(page.getByRole("heading", { name: "Результаты сравнения" })).toBeFocused();
  await expect(report).toContainText("Демонстрационный университет Центральный");
  await expect(report).toContainText("1-й семестр");
  const chart = report.getByRole("region", { name: "Результат по дисциплинам" });
  await expect(chart).toContainText("33,3");
  await expect(chart).toContainText("Найдено пар · 2");
  for (const category of ["Без найденной пары", "Уточнить перезачёт", "Кандидаты на перезачёт"]) {
    const legendRow = chart.locator("dl > div").filter({ hasText: category });
    await expect(legendRow.locator("dd")).toHaveText("1");
  }
  const debt = report.getByRole("region", { name: /Дисциплины без пары среди отмеченных/ });
  await expect(debt).toContainText("Дискретные структуры");
  await expect(debt).not.toContainText("Математический анализ");
  await page.getByText("Все соответствия и расчёт часов", { exact: true }).click();
  await expect(report.getByRole("row")).toHaveCount(4);
  const math = report.getByRole("row").filter({ has: page.getByRole("rowheader", { name: /Математический анализ/ }) });
  await expect(math).toContainText("Возможное совпадение");
  const programming = report.getByRole("row").filter({ has: page.getByRole("rowheader", { name: /Введение в программирование/ }) });
  await expect(programming).toContainText("Требуется проверка");
  await programming.getByText("Почему", { exact: true }).click();
  await expect(programming).toContainText("часы не указаны");
  await expect(programming).toContainText("темы не указаны");
  await expect(report.getByRole("row").filter({ has: page.getByRole("rowheader", { name: /Дискретные структуры/ }) })).toContainText("Без пары");
  await page.getByRole("button", { name: "К дисциплинам" }).click();
  await page.getByRole("button", { name: "Период", exact: true }).click();
  await page.getByRole("group", { name: "По какой семестр смотреть новый план?" }).getByRole("radio", { name: "2", exact: true }).check();
  await page.getByRole("button", { name: "К дисциплинам" }).click();
  await expect(report).toHaveCount(0);
  await page.getByRole("button", { name: "К расчёту" }).click();
  await compare.click();
  await page.getByText("Все соответствия и расчёт часов", { exact: true }).click();
  await expect(report.getByRole("row")).toHaveCount(7);
  await page.getByRole("button", { name: "К дисциплинам" }).click();
  await page.getByRole("button", { name: "Удалить Введение в программирование" }).click();
  await page.getByRole("checkbox", { name: /Математический анализ/ }).uncheck();
  await page.getByRole("button", { name: "К расчёту" }).click();
  await compare.click();
  await page.getByText("Все соответствия и расчёт часов", { exact: true }).click();
  await expect(report.getByRole("cell", { name: "Без пары", exact: true })).toHaveCount(6);
  await expect(chart).toHaveCount(0);
  await page.getByRole("button", { name: "К дисциплинам" }).click();
  await page.getByRole("button", { name: "Период", exact: true }).click();
  await page.getByRole("button", { name: "К выбору программ" }).click();
  await page.locator("#source-university").selectOption("");
  await expect(report).toHaveCount(0);
  await expect(page.locator("#target-program")).toHaveValue("program-b");
});

test("узкий экран: форма помещается, таблица прокручивается внутри отчёта", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await selectPrograms(page);
  await page.getByText("Добавить предмет вручную", { exact: true }).click();
  await page.getByLabel("Название дисциплины", { exact: true }).fill("Незавершённый ввод");
  await page.getByRole("button", { name: "Очистить ручной ввод" }).click();
  await page.getByRole("button", { name: "К расчёту" }).click();
  await page.getByRole("button", { name: "Сравнить дисциплины", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Результаты сравнения" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByText("Все соответствия и расчёт часов", { exact: true }).click();
  const table = page.getByRole("region", { name: "Таблица соответствий, прокручивается по горизонтали" });
  expect(await table.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(true);
});

test("режим с ИИ без ключа показывает результат SQLite и сообщение о переключении", async ({ page }) => {
  await selectPrograms(page);
  await page.getByRole("checkbox", { name: /Математический анализ/ }).check();
  await page.getByRole("button", { name: "К расчёту" }).click();
  await page.getByRole("radio", { name: /^С ИИ/ }).check();
  const pending = page.waitForResponse((response) => response.url().endsWith("/api/comparisons"));
  await page.getByRole("button", { name: "Сравнить дисциплины", exact: true }).click();
  const response = await pending;
  expect(response.ok()).toBe(true);
  expect(await response.json()).toMatchObject({ mode: "local_fallback" });
  const report = page.getByRole("region", { name: "Результаты сравнения", exact: true });
  await expect(report).toContainText("Показано локальное сравнение.");
  await page.getByText("Все соответствия и расчёт часов", { exact: true }).click();
  await expect(report.getByRole("row")).toHaveCount(4);
});
