import { expect, type Page } from "@playwright/test";
import { test } from "./signed-in";
import { curriculumExample } from "../../src/contracts/examples";

const a = curriculumExample;
const b = {
  university: { id: "uni-b", name: "Демонстрационный университет Б" },
  program: { ...a.program, id: "program-b", universityId: "uni-b", name: "Программная инженерия" },
  courses: [{ ...a.courses[0], id: "b-code", programId: "program-b", name: "Основы программирования", hours: null }],
};

async function mockCatalog(page: Page, targetUniversityId = b.university.id) {
  const target = {
    ...b,
    university: { ...b.university, id: targetUniversityId },
    program: { ...b.program, universityId: targetUniversityId },
  };
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/universities") {
      await route.fulfill({ json: { items: [a.university, target.university] } });
    } else if (url.pathname === "/api/programs") {
      const plan = url.searchParams.get("universityId") === "uni-a" ? a : target;
      await route.fulfill({ json: { items: [plan.program] } });
    } else {
      const plan = url.pathname.endsWith("program-a") ? a : target;
      await route.fulfill({ json: { program: plan.program, courses: plan.courses } });
    }
  });
}

test("два выбора независимы; смена вуза убирает старые дисциплины", async ({ page }) => {
  await mockCatalog(page);
  await page.goto("/compare");
  const source = page.getByRole("region", { name: "Где вы учитесь" });
  const target = page.getByRole("region", { name: "Куда хотите перевестись" });
  await source.getByLabel("Университет", { exact: true }).selectOption("uni-a");
  await source.getByLabel("Образовательная программа").selectOption("program-a");
  await expect(source.getByRole("link", { name: /Дисциплины/ })).toBeVisible();
  await expect(target.getByLabel("Университет", { exact: true })).toHaveValue("");

  await target.getByLabel("Университет", { exact: true }).selectOption("uni-b");
  await target.getByLabel("Образовательная программа").selectOption("program-b");
  await expect(target.getByRole("link", { name: /Дисциплины/ })).toHaveAttribute("href", "/programs/program-b");
  await expect(source.getByLabel("Образовательная программа")).toHaveValue("program-a");

  await source.getByLabel("Университет", { exact: true }).selectOption("uni-b");
  await expect(source.getByLabel("Образовательная программа")).toHaveValue("");
  await expect(source.getByRole("link", { name: /Дисциплины/ })).toHaveCount(0);
  await expect(target.getByLabel("Образовательная программа")).toHaveValue("program-b");
  await expect(target.getByText("Демонстрационный учебный план.", { exact: false })).toBeVisible();
});

test("недоступный API не создаёт вымышленные данные; повтор восстанавливает каталог", async ({ page }) => {
  let unavailable = true;
  await page.route("**/api/universities", async (route) => {
    if (unavailable) await route.fulfill({ status: 503, json: { error: { code: "DATABASE_UNAVAILABLE", message: "База данных недоступна." } } });
    else await route.fulfill({ json: { items: [a.university] } });
  });
  await page.goto("/compare");
  const catalog = page.getByRole("region", { name: "Выберите программы для перевода" });
  await expect(catalog.getByRole("alert")).toContainText("База данных недоступна.");
  await expect(page.getByLabel("Университет", { exact: true }).first()).toBeDisabled();
  unavailable = false;
  await page.getByRole("button", { name: "Повторить загрузку каталога" }).click();
  await expect(page.getByLabel("Университет", { exact: true }).first()).toBeEnabled();
  await expect(catalog.getByRole("alert")).toHaveCount(0);
});

test("пустой каталог показан явно", async ({ page }) => {
  await page.route("**/api/universities", (route) => route.fulfill({ json: { items: [] } }));
  await page.goto("/compare");
  await expect(page.getByText("В каталоге пока нет университетов.", { exact: false })).toBeVisible();
  await expect(page.getByLabel("Университет", { exact: true }).first()).toBeDisabled();
});

test("ошибка загрузки программ допускает повтор без сброса вуза", async ({ page }) => {
  await mockCatalog(page);
  let requests = 0;
  await page.route("**/api/programs?**", async (route) => {
    requests += 1;
    if (requests === 1) await route.fulfill({ status: 500, json: { error: { code: "INTERNAL_ERROR", message: "Не удалось обработать запрос." } } });
    else await route.fulfill({ json: { items: [a.program] } });
  });
  await page.goto("/compare");
  const source = page.getByRole("region", { name: "Где вы учитесь" });
  await source.getByLabel("Университет", { exact: true }).selectOption("uni-a");
  await expect(source.getByRole("alert")).toBeVisible();
  await source.getByRole("button", { name: "Повторить загрузку программ" }).click();
  await source.getByLabel("Образовательная программа").selectOption("program-a");
  await expect(source.getByRole("link", { name: /Дисциплины/ })).toBeVisible();
});

test("предвыбранный вуз сохраняется при повторном выборе и устаревшей загрузке", async ({ page }) => {
  const targetUniversityId = "mgimo";
  await mockCatalog(page, targetUniversityId);
  let releaseSlowList: (() => void) | undefined;
  await page.route("**/api/programs?universityId=uni-a", async (route) => {
    await new Promise<void>((resolve) => { releaseSlowList = resolve; });
    await route.fulfill({ json: { items: [a.program] } });
  });
  await page.goto(`/compare?targetUniversity=${targetUniversityId}`);
  const university = page.locator("#target-university");
  const program = page.locator("#target-program");
  await expect(university).toHaveValue(targetUniversityId);
  await program.selectOption("program-b");
  await university.dispatchEvent("change");
  await expect(program).toHaveValue("program-b");
  await university.selectOption("uni-a");
  await expect.poll(() => Boolean(releaseSlowList)).toBe(true);
  await university.selectOption(targetUniversityId);
  await program.selectOption("program-b");
  releaseSlowList?.();
  await expect(program).toHaveValue("program-b");
  await expect(program.locator('option[value="program-a"]')).toHaveCount(0);
});
