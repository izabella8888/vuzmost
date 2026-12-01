import { test, expect } from "@playwright/test";

test("регистрация, обновление, выход, защита кабинета и повторный вход", async ({ page }) => {
  const email = `student-${Date.now()}@gmail.com`;
  const password = "My demo passphrase 2026";
  const home = await page.goto("/");
  expect(home?.status()).toBe(200);
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { name: "Три шага через ВузМост" })).toBeVisible();
  await page.getByRole("link", { name: "Как это работает →" }).click();
  await expect(page).toHaveURL(/\/about$/);
  await page.goto("/");
  await page.getByRole("link", { name: "Построить мой маршрут ↗" }).click();
  await expect(page).toHaveURL(/\/login$/);

  const sources = await page.goto("/sources");
  expect(sources?.status()).toBe(200);
  await expect(page).toHaveURL(/\/sources$/);
  await expect(page.getByRole("heading", { name: "Источники учебных планов" })).toBeVisible();

  for (const path of ["/compare", "/account"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/login$/);
  }
  const forbidden = await page.request.get("/api/universities");
  expect(forbidden.status()).toBe(401);
  await page.goto("/account");
  await expect(page).toHaveURL(/\/login$/);
  await page.getByRole("link", { name: "Зарегистрироваться", exact: true }).click();
  await expect(page.getByText("Минимум 8 символов.")).toBeVisible();
  await page.locator("#auth-name").fill("Студентка");
  const emailField = page.locator("#auth-email");
  const registrationAlert = page.getByRole("region", { name: "Регистрация" }).getByRole("alert");
  await emailField.fill("student@gmail");
  await page.locator("#auth-password").fill(password);
  await page.locator("#auth-confirmation").fill(password);
  await page.getByRole("button", { name: "Создать аккаунт" }).click();
  await expect(registrationAlert).toContainText("name@gmail.com");
  await expect(emailField).toBeFocused();
  await emailField.fill("student@example.com");
  await page.getByRole("button", { name: "Создать аккаунт" }).click();
  await expect(registrationAlert).toHaveText("Для регистрации используйте почту Яндекса, Mail.ru или Gmail.");
  await expect(emailField).toBeFocused();
  await emailField.fill(email);
  await expect(registrationAlert).toHaveCount(0);
  await page.getByRole("button", { name: "Создать аккаунт" }).click();
  await expect(page).toHaveURL(/\/account$/);
  await expect(page.getByRole("heading", { name: "Здравствуйте, Студентка!" })).toBeVisible();
  const catalog = await page.request.get("/api/universities");
  expect(catalog.status()).toBe(200);
  await page.reload();
  await expect(page.getByText(email, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Выйти из аккаунта" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto("/account");
  await expect(page).toHaveURL(/\/login$/);
  await page.locator("#auth-email").fill(email);
  await page.locator("#auth-password").fill("incorrect");
  await page.getByRole("button", { name: "Войти", exact: true }).click();
  await expect(page.getByRole("region", { name: "Вход" }).getByRole("alert")).toHaveText("Неверный email или пароль.");
  await page.locator("#auth-password").fill(password);
  await page.getByRole("button", { name: "Войти", exact: true }).click();
  await expect(page).toHaveURL(/\/account$/);
});

test("гость читает факт и после регистрации открывает сравнение с выбранным вузом", async ({ page }) => {
  await page.route("**/api/universities", (route) => route.fulfill({
    json: { items: [{ id: "mgimo", name: "МГИМО" }] },
  }));
  await page.route("**/api/programs?**", (route) => route.fulfill({ json: { items: [] } }));

  await page.goto("/");
  await page.getByRole("link", { name: "Факты о вузах →" }).click();
  await expect(page).toHaveURL(/\/universities$/);
  await expect(page.getByRole("article")).toHaveCount(12);
  await expect(page.getByRole("heading", { name: "МАИ — Московский авиационный институт", exact: true })).toBeVisible();

  const card = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "МГИМО", exact: true }) });
  await expect(card.getByText("53 языка")).toBeVisible();
  await card.getByText("Узнать больше").click();
  await expect(card.getByRole("link", { name: "Источник вуза ↗" })).toBeVisible();
  await card.getByRole("link", { name: /Сравнить программы/ }).click();
  await expect(page).toHaveURL(/\/login\?targetUniversity=mgimo$/);
  await page.getByRole("link", { name: "Зарегистрироваться" }).click();
  await expect(page).toHaveURL(/\/register\?targetUniversity=mgimo$/);
  await page.locator("#auth-name").fill("Студентка");
  await page.locator("#auth-email").fill(`facts-${Date.now()}@gmail.com`);
  await page.locator("#auth-password").fill("My demo passphrase 2026");
  await page.locator("#auth-confirmation").fill("My demo passphrase 2026");
  await page.getByRole("button", { name: "Создать аккаунт" }).click();

  await expect(page).toHaveURL(/\/compare\?targetUniversity=mgimo$/);
  await expect(page.locator("#target-university")).toHaveValue("mgimo");
  await expect(page.locator("#source-university")).toHaveValue("");
});
