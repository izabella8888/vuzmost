import { expect, type Locator, type Page } from "@playwright/test";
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

async function expectEqualCards(cards: Locator, count: number) {
  await expect(cards).toHaveCount(count);
  await expect.poll(() => cards.evaluateAll((elements) => {
    const sizes = elements.map((element) => element.getBoundingClientRect());
    return sizes.every(({ width, height }) =>
      width > 0 && height > 0 && Math.abs(width - sizes[0].width) < 1 && Math.abs(height - sizes[0].height) < 1);
  })).toBe(true);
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
  await expect(report).toContainText("Найдено пар: 2 из 3");
  const printTable = report.getByRole("table", { name: "Дисциплины и разница в академических часах" });
  const tableToggle = report.getByRole("button", { name: "Все соответствия и расчёт часов" });
  const chart = report.getByRole("region", { name: "Итоги по дисциплинам" });
  const diagram = chart.getByRole("img", { name: /Диаграмма результатов: 33,3\s*% дисциплин без пары/ });
  await expect(diagram).toContainText("вероятные досдачи");
  await expect(diagram.locator("svg")).toHaveAttribute("width", "120");
  await expect(diagram.locator("svg")).toHaveAttribute("height", "120");
  await expect(chart).toContainText("1 из 3 дисциплин принимающего плана");
  await expect(printTable).toBeHidden();
  await expect(tableToggle).toHaveAttribute("aria-expanded", "false");
  await page.emulateMedia({ media: "print" });
  await expect(printTable).toBeVisible();
  await expect(diagram.locator("svg")).toBeVisible();
  await expect(diagram.locator("circle")).toHaveCount(3);
  await expect(printTable.getByRole("row")).toHaveCount(4);
  await page.emulateMedia({ media: "screen" });
  await expect(printTable).toBeHidden();
  await tableToggle.click();
  await page.emulateMedia({ media: "print" });
  await expect(printTable.getByRole("row")).toHaveCount(4);
  await page.emulateMedia({ media: "screen" });
  await expect(tableToggle).toHaveAttribute("aria-expanded", "true");
  await expect(printTable).toBeVisible();
  await tableToggle.click();

  await expect(diagram).toBeVisible();
  for (const category of ["Без пары", "Нужно уточнить", "Кандидаты на перезачёт"]) {
    const legendRow = chart.locator("dl > div").filter({ hasText: category });
    await expect(legendRow.locator("dd strong")).toHaveText("1");
    await expect(legendRow.locator("dd")).toHaveText(/1 \(33,3\s*%\)/);
  }
  const debt = report.getByRole("region", { name: /придётся досдать/ });
  await expect(debt).toContainText("Дискретные структуры");
  await expect(debt).not.toContainText("Математический анализ");
  const review = report.getByRole("region", { name: /Что уточнить по найденным дисциплинам/ });
  await expect(review).toContainText("Введение в программирование");
  await expect(review).toContainText("Нет данных о часах в пройденной дисциплине");
  const candidates = report.getByRole("region", { name: /Кандидаты на перезачёт/ });
  await expect(candidates).toContainText("Математический анализ");
  const completedHours = candidates.getByText("Пройдено", { exact: true }).locator("..");
  const targetHours = candidates.getByText("В новом вузе", { exact: true }).locator("..");
  await expect(completedHours).toContainText("144 акад. ч.");
  await expect(targetHours).toContainText("144 акад. ч.");
  await page.getByText("Все соответствия и расчёт часов", { exact: true }).click();
  await expect(report.getByRole("row")).toHaveCount(4);
  const math = report.getByRole("row").filter({ has: page.getByRole("rowheader", { name: /Математический анализ/ }) });
  await expect(math).toContainText("Возможное совпадение");
  const programming = report.getByRole("row").filter({ has: page.getByRole("rowheader", { name: /Введение в программирование/ }) });
  await expect(programming).toContainText("Нужно уточнить");
  await programming.getByText("Почему", { exact: true }).click();
  await expect(programming).toContainText("часы не указаны");
  await expect(programming).toContainText("темы не указаны");
  await expect(report.getByRole("row").filter({ has: page.getByRole("rowheader", { name: /Дискретные структуры/ }) })).toContainText("Без пары");
  await page.getByRole("button", { name: "К дисциплинам" }).click();
  await page.getByRole("button", { name: "Период", exact: true }).click();
  await page.getByRole("group", { name: "С какого семестра вы хотите начать в новом вузе?" }).getByRole("radio", { name: "3", exact: true }).check();
  await expect(page.getByText("Проверим предметы новой программы за семестры 1–2.")).toBeVisible();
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
  await expect(chart).toContainText("Найдено пар: 0 из 6");
  await expect(chart.getByRole("img", { name: /Диаграмма результатов: 100\s*% дисциплин без пары/ })).toBeVisible();
  await expect(chart.getByText("вероятные досдачи")).toHaveCount(0);
  await expect(debt).toHaveCount(0);
  await expect(report.getByText(/Вы не отметили пройденные предметы/)).toBeVisible();
  await page.getByRole("button", { name: "К дисциплинам" }).click();
  await page.getByRole("button", { name: "Период", exact: true }).click();
  await page.getByRole("button", { name: "К выбору программ" }).click();
  await page.locator("#source-university").selectOption("");
  await expect(report).toHaveCount(0);
  await expect(page.locator("#target-program")).toHaveValue("program-b");
});

test("парные плашки сохраняют одинаковые размеры при сужении экрана", async ({ page }) => {
  await page.goto("/compare");
  await page.locator("#source-university").selectOption("uni-a");
  await page.locator("#source-program").selectOption("program-a");
  await expect(page.getByText("Демонстрационный учебный план. Не является официальным документом вуза.")).toBeVisible();

  const widths = [320, 375, 390, 430, 620, 621, 760, 761, 768, 1440];
  for (const width of widths) {
    await page.setViewportSize({ width, height: 844 });
    await expectEqualCards(page.locator("section[data-side]"), 2);
  }

  await page.locator("#target-university").selectOption("uni-b");
  await page.locator("#target-program").selectOption("program-b");
  await page.getByRole("button", { name: "Выбрать период" }).click();
  for (const width of widths) {
    await page.setViewportSize({ width, height: 844 });
    await expectEqualCards(page.locator("fieldset:has(input[name='source-period']), fieldset:has(input[name='target-period'])"), 2);
    await expectEqualCards(page.getByRole("navigation", { name: "Шаги заполнения" }).getByRole("button"), 3);
  }

  await page.getByRole("button", { name: "К дисциплинам" }).click();
  await page.getByRole("button", { name: "К расчёту" }).click();
  for (const width of widths) {
    await page.setViewportSize({ width, height: 844 });
    await expectEqualCards(page.locator("label:has(input[name='comparison-mode'])"), 2);
  }
  await page.getByRole("button", { name: "Сравнить дисциплины", exact: true }).click();
  const legend = page.getByRole("region", { name: "Итоги по дисциплинам" }).locator("dl > div");
  for (const width of widths) {
    await page.setViewportSize({ width, height: 844 });
    await expectEqualCards(legend, 3);
  }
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

test("весь принимающий план выбирается на узком экране", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await selectPrograms(page);
  await page.getByRole("button", { name: "Период", exact: true }).click();
  const target = page.locator("fieldset:has(input[name='target-period'])");
  const wholePlan = target.getByRole("radio", { name: "Весь план", exact: true });
  await wholePlan.click();
  await expect(wholePlan).toBeChecked();
  await expect(target.getByText("В сравнение войдёт весь план принимающей программы · 8 семестров.")).toBeVisible();
  await page.getByRole("button", { name: "К дисциплинам" }).click();
  await page.getByRole("button", { name: "Отметить все за этот период" }).click();
  await expect(page.getByRole("status").filter({ hasText: "отмечено" })).toContainText("отмечено 3 из 3");
  await page.getByRole("button", { name: "К расчёту" }).click();
  const request = page.waitForRequest((req) => req.method() === "POST" && req.url().endsWith("/api/comparisons"));
  await page.getByRole("button", { name: "Сравнить дисциплины", exact: true }).click();
  expect((await request).postDataJSON()).toMatchObject({ sourceSemester: 1, targetSemester: 8 });
  await expect(page.getByRole("heading", { name: "Результаты сравнения" })).toBeVisible();
});
