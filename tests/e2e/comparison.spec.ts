import { expect, type Page } from "@playwright/test";
import { test } from "./signed-in";
import plans from "../../data/demo-catalog.json";
import type { ComparisonRequest, ComparisonResponse } from "../../src/contracts/schemas";

async function selectPlans(page: Page, withPlanLinks = false) {
  await page.route("**/api/universities", (route) => route.fulfill({ json: { items: plans.map((plan) => plan.university) } }));
  await page.route("**/api/programs?**", (route) => route.fulfill({ json: { items: plans.filter((plan) => plan.university.id === new URL(route.request().url()).searchParams.get("universityId")).map((plan) => plan.program) } }));
  await page.route("**/api/programs/*", (route) => {
    const plan = plans.find((plan) => route.request().url().endsWith(plan.program.id))!;
    const program = withPlanLinks
      ? { ...plan.program, dataKind: "official", sourceUrl: `https://example.com/${plan.program.id}.pdf` }
      : plan.program;
    return route.fulfill({ json: { program, courses: plan.courses } });
  });
  await page.goto("/compare");
  await page.locator("#source-university").selectOption("uni-a");
  await page.locator("#source-program").selectOption("program-a");
  await page.locator("#target-university").selectOption("uni-b");
  await page.locator("#target-program").selectOption("program-b");
  await page.getByRole("button", { name: "Выбрать период" }).click();
  await page.getByRole("button", { name: "К дисциплинам" }).click();
}

const response: ComparisonResponse = {
  mode: "local", summary: { total: 1, possible_match: 1, review_required: 0, not_found: 0 },
  rows: [{ target: { id: "b-math", name: "Математический анализ", semester: 1, hours: 144 }, match: { kind: "catalog", id: "a-math", name: "Математический анализ", hours: 144 }, category: "possible_match", explanations: ["Названия совпадают."], warnings: [] }],
};

test("режим с ИИ отправляется явно, локальный результат при сбое отмечается в таблице", async ({ page }) => {
  let requestedMode: ComparisonRequest["mode"] | undefined;
  await page.route("**/api/comparisons", (route) => {
    requestedMode = route.request().postDataJSON().mode;
    return route.fulfill({ json: { ...response, mode: "local_fallback" } });
  });
  await selectPlans(page, true);
  await page.getByRole("checkbox", { name: /Математический анализ/ }).check();
  await page.getByRole("button", { name: "К расчёту" }).click();
  await expect(page.getByRole("radio", { name: /^Локально/ })).toBeChecked();
  await page.getByRole("radio", { name: /^С ИИ/ }).check();
  await expect(page.getByText(/отправляются в GigaChat/)).toBeVisible();
  await page.getByRole("button", { name: "Сравнить дисциплины" }).click();
  await expect(page.getByText(/Показано локальное сравнение/)).toBeVisible();
  const planLinks = page.getByRole("link", { name: /^Учебный план:/ });
  await expect(planLinks).toHaveCount(2);
  await expect(planLinks.nth(0)).toHaveAttribute("href", "https://example.com/program-a.pdf");
  await expect(planLinks.nth(1)).toHaveAttribute("href", "https://example.com/program-b.pdf");
  expect(requestedMode).toBe("hybrid");
});

test("предметы уходят по контракту; результат скрывается при изменении, блоки независимы", async ({ page }) => {
  let sent: ComparisonRequest | undefined;
  await page.route("**/api/comparisons", (route) => { sent = route.request().postDataJSON(); return route.fulfill({ json: response }); });
  await selectPlans(page);
  await page.getByRole("checkbox", { name: /Математический анализ/ }).check();
  await page.getByText("Добавить предмет вручную", { exact: true }).click();
  await page.getByLabel("Название дисциплины", { exact: true }).fill("Введение в программирование");
  await page.getByRole("button", { name: "Добавить дисциплину", exact: true }).click();
  await page.getByRole("button", { name: "К расчёту" }).click();
  await page.getByRole("button", { name: "Сравнить дисциплины" }).click();
  await expect(page.getByRole("heading", { name: "Результаты сравнения" })).toBeVisible();
  expect(sent).toMatchObject({ sourceProgramId: "program-a", targetProgramId: "program-b", targetSemester: 1, mode: "local", completedCourses: [{ kind: "catalog", courseId: "a-math" }, { kind: "manual", name: "Введение в программирование", hours: null, topics: [] }] });
  await page.getByRole("button", { name: "К дисциплинам" }).click();
  await page.getByRole("button", { name: "Период", exact: true }).click();
  await expect(page.getByRole("group", { name: "Сколько семестров вы уже закончили?" })).toBeVisible();
  const targetPeriod = page.getByRole("group", { name: "С какого семестра вы хотите начать в новом вузе?" });
  await targetPeriod.getByRole("radio", { name: "1", exact: true }).check();
  await expect(page.getByRole("button", { name: "К дисциплинам" })).toBeDisabled();
  await targetPeriod.getByRole("radio", { name: "3", exact: true }).check();
  await page.getByRole("button", { name: "К дисциплинам" }).click();
  await expect(page.getByRole("heading", { name: "Результаты сравнения" })).toHaveCount(0);
  await page.getByRole("button", { name: "Период", exact: true }).click();
  await page.getByRole("button", { name: "К выбору программ" }).click();
  await page.locator("#target-university").selectOption("");
  await expect(page.getByRole("button", { name: "Выбрать период" })).toBeDisabled();
  await page.locator("#target-university").selectOption("uni-b");
  await page.locator("#target-program").selectOption("program-b");
  await page.getByRole("button", { name: "Выбрать период" }).click();
  await page.getByRole("button", { name: "К дисциплинам" }).click();
  await expect(page.getByRole("checkbox", { name: /Математический анализ/ })).toBeChecked();
  await expect(page.getByRole("list", { name: "Добавленные вручную предметы" })).toContainText("Введение в программирование");
  await page.getByRole("button", { name: "Период", exact: true }).click();
  await page.getByRole("button", { name: "К выбору программ" }).click();
  await page.locator("#source-university").selectOption("");
  await expect(page.getByRole("button", { name: "Сравнить дисциплины" })).toHaveCount(0);
  await expect(page.locator("#target-program")).toHaveValue("program-b");
});

test("ошибка допускает повтор без потери предметов; пустой список допустим", async ({ page }) => {
  let fail = true;
  let sent: ComparisonRequest | undefined;
  await page.route("**/api/comparisons", (route) => {
    sent = route.request().postDataJSON();
    return fail ? route.fulfill({ status: 503, json: { error: { code: "DATABASE_UNAVAILABLE", message: "База данных недоступна." } } }) : route.fulfill({ json: response });
  });
  await selectPlans(page);
  await page.getByRole("checkbox", { name: /Математический анализ/ }).check();
  await page.getByRole("button", { name: "К расчёту" }).click();
  await page.getByRole("button", { name: "Сравнить дисциплины" }).click();
  const form = page.getByRole("region", { name: "Как искать совпадения?", exact: true });
  await expect(form.getByRole("alert")).toContainText("База данных недоступна.");
  await page.getByRole("button", { name: "Дисциплины", exact: true }).click();
  await expect(page.getByRole("checkbox", { name: /Математический анализ/ })).toBeChecked();
  fail = false;
  await page.getByRole("checkbox", { name: /Математический анализ/ }).uncheck();
  await page.getByRole("button", { name: "К расчёту" }).click();
  await page.getByRole("button", { name: "Сравнить дисциплины" }).click();
  await expect(page.getByRole("heading", { name: "Результаты сравнения" })).toBeVisible();
  expect(sent?.completedCourses).toEqual([]);
  await expect(form.getByRole("alert")).toHaveCount(0);
});

test("отменённый ответ не возвращает старую таблицу и не блокирует повтор", async ({ page }) => {
  let release: (() => void) | undefined;
  let first = true;
  await page.route("**/api/comparisons", async (route) => {
    if (first) {
      first = false;
      await new Promise<void>((resolve) => { release = resolve; });
    }
    await route.fulfill({ json: response }).catch(() => {}); // Запрос может быть отменён браузером.
  });
  await selectPlans(page);
  const checkbox = page.getByRole("checkbox", { name: /Математический анализ/ });
  const button = page.getByRole("button", { name: "Сравнить дисциплины" });
  await checkbox.check();
  await page.getByRole("button", { name: "К расчёту" }).click();
  await button.click();
  await expect.poll(() => Boolean(release)).toBe(true);
  await page.getByRole("button", { name: "Дисциплины", exact: true }).click();
  await checkbox.uncheck();
  await checkbox.check();
  await page.getByRole("button", { name: "К расчёту" }).click();
  await expect(button).toBeEnabled();
  release!();
  await expect(page.getByRole("heading", { name: "Результаты сравнения" })).toHaveCount(0);
  await button.click();
  await expect(page.getByRole("heading", { name: "Результаты сравнения" })).toBeVisible();
});

test("явная отмена сохраняет предметы и позволяет повторить сравнение", async ({ page }) => {
  let release: (() => void) | undefined;
  let first = true;
  await page.route("**/api/comparisons", async (route) => {
    if (first) {
      first = false;
      await new Promise<void>((resolve) => { release = resolve; });
    }
    await route.fulfill({ json: response }).catch(() => {});
  });
  await selectPlans(page);
  const checkbox = page.getByRole("checkbox", { name: /Математический анализ/ });
  await checkbox.check();
  await page.getByRole("button", { name: "К расчёту" }).click();
  await page.getByRole("button", { name: "Сравнить дисциплины" }).click();
  await expect.poll(() => Boolean(release)).toBe(true);
  await page.getByRole("button", { name: "Отменить сравнение" }).click();
  await expect(page.getByText("Сравнение отменено.", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Дисциплины", exact: true }).click();
  await expect(checkbox).toBeChecked();
  await page.getByRole("button", { name: "К расчёту" }).click();
  release!();
  await expect(page.getByRole("heading", { name: "Результаты сравнения" })).toHaveCount(0);
  await page.getByRole("button", { name: "Сравнить дисциплины" }).click();
  await expect(page.getByRole("heading", { name: "Результаты сравнения" })).toBeVisible();
});
