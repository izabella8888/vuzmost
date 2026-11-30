import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import official from "../../data/official-catalog.json";
import { initializeAccountDatabase } from "../../scripts/account-database";
import { POST as register } from "../../src/app/api/auth/register/route";
import { listComparisons, readComparison } from "../../src/server/account/comparisons";
import plans from "../../data/demo-catalog.json";
import { seedCatalog } from "../../scripts/seed-catalog";
import { POST } from "../../src/app/api/comparisons/route";
import { comparisonResponseSchema } from "../../src/contracts/schemas";

vi.mock("server-only", () => ({}));

const payload = {
  sourceProgramId: "program-a",
  targetProgramId: "program-b",
  targetSemester: 1,
  mode: "local",
  completedCourses: [
    { kind: "catalog", courseId: "a-math" },
    { kind: "manual", id: "manual-1", name: "Введение в программирование", hours: null, topics: [] },
  ],
};

let directory: string;

beforeAll(() => {
  directory = mkdtempSync(join(tmpdir(), "vuzmost-comparisons-"));
  const path = join(directory, "catalog.sqlite");
  seedCatalog(path, plans, official);
  const accounts = join(directory, "accounts.sqlite");
  initializeAccountDatabase(accounts);
  vi.stubEnv("VUZMOST_ACCOUNT_DB_PATH", accounts);
  vi.stubEnv("VUZMOST_APP_ORIGIN", "http://localhost");
  vi.stubEnv("VUZMOST_DB_PATH", path);
  vi.stubEnv("GIGACHAT_CREDENTIALS", "");
});

afterEach(() => vi.unstubAllGlobals());

afterAll(() => {
  vi.unstubAllEnvs();
  rmSync(directory, { recursive: true, force: true });
});

function compare(input: unknown, cookie?: string) {
  return POST(new Request("http://localhost/api/comparisons", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) },
    body: JSON.stringify(input),
  }));
}

describe("POST /api/comparisons", () => {
  it("суммирует нагрузку по двум семестрам один раз на дисциплину", async () => {
    const [tsu, tusur] = official;
    const input = { sourceProgramId: tsu.program.id, targetProgramId: tusur.program.id, mode: "local", completedCourses: [] };
    const first = comparisonResponseSchema.parse(await (await compare({ ...input, targetSemester: 1 })).json());
    const second = comparisonResponseSchema.parse(await (await compare({ ...input, targetSemester: 2 })).json());
    expect(first.rows.reduce((sum, row) => sum + (row.target.hours ?? 0), 0)).toBe(1080);
    expect(second.rows.reduce((sum, row) => sum + (row.target.hours ?? 0), 0)).toBe(2160);
    expect(second.rows.filter((row) => row.target.name === "Иностранный язык")).toHaveLength(1);
    const third = comparisonResponseSchema.parse(await (await compare({ ...input, targetSemester: 3 })).json());
    expect(third.rows.find((row) => row.target.name === "Иностранный язык")?.target.hours).toBe(324);
    expect(third.rows.find((row) => row.target.name === "Операционные системы")?.target.hours).toBeNull();
    expect(third.rows.find((row) => row.target.name === "Управление жизненным циклом программных систем")?.target.hours).toBe(180);
    const invalid = await compare({ ...input, sourceSemester: 1, targetSemester: 1, completedCourses: [{
      kind: "catalog", courseId: tsu.courses.find((course) => course.semester === 2)!.id,
    }] });
    expect(invalid.status).toBe(400);
  });

  it("сравнивает два плана МГУ с одинаковой нагрузкой первого курса", async () => {
    const source = official.find(({ program }) => program.id === "msu-030502-physics-2025")!;
    const target = official.find(({ program }) => program.id === "msu-030501-astronomy-2025")!;
    const completed = source.courses.filter(({ semester }) => semester <= 2);
    const report = comparisonResponseSchema.parse(await (await compare({
      sourceProgramId: source.program.id, targetProgramId: target.program.id,
      targetSemester: 2, sourceSemester: 2, mode: "local",
      completedCourses: completed.map(({ id }) => ({ kind: "catalog", courseId: id })),
    })).json());
    const firstYearLoads = completed.flatMap((course) =>
      (course.semesterLoads ?? [{ semester: course.semester, hours: course.hours }])
        .filter(({ semester }) => semester <= 2),
    );
    expect(firstYearLoads.reduce((sum, load) => sum + (load.hours ?? 0), 0)).toBe(2160);
    expect(report.rows.reduce((sum, row) => sum + (row.target.hours ?? 0), 0)).toBe(2160);
    expect(completed).toHaveLength(12);
    expect(report.summary).toEqual({ total: 15, not_found: 4, review_required: 11, possible_match: 0 });
    expect(report.rows.find(({ target }) => target.name === "Математический анализ")?.match).toMatchObject({ hours: 432 });
    expect(report.rows.filter(({ category }) => category === "not_found").map(({ target }) => target.name)).toEqual(
      expect.arrayContaining(["Общая астрономия", "Сферическая астрономия", "Математическая обработка наблюдений"]),
    );
  });

  it("сравнивает нагрузку МГУ за два семестра с нагрузкой за четыре", async () => {
    const response = await compare({
      sourceProgramId: "msu-030501-astronomy-2025", targetProgramId: "msu-030501-astronomy-2025",
      sourceSemester: 2, targetSemester: 4, mode: "local",
      completedCourses: [{ kind: "catalog", courseId: "msu-030501-astronomy-2025-language" }],
    });
    const report = comparisonResponseSchema.parse(await response.json());
    expect(report.rows.reduce((sum, row) => sum + (row.target.hours ?? 0), 0)).toBe(4176);
    expect(report.rows.find((row) => row.target.name === "Иностранный язык")).toMatchObject({
      target: { hours: 288 }, match: { hours: 144 },
    });
  });

  it("включает дисциплины старших семестров МИИТа с подтверждёнными часами", async () => {
    const input = {
      sourceProgramId: "miit-plan-4347460", targetProgramId: "miit-plan-4347460",
      mode: "local", completedCourses: [],
    };
    const early = comparisonResponseSchema.parse(await (await compare({ ...input, targetSemester: 4 })).json());
    const late = comparisonResponseSchema.parse(await (await compare({ ...input, targetSemester: 10 })).json());
    expect(late.rows.length).toBeGreaterThan(early.rows.length);
    expect(early.rows.some((row) => row.target.name === "Финансовая математика")).toBe(false);
    expect(late.rows.find((row) => row.target.name === "Финансовая математика")?.target).toMatchObject({ semester: 9, hours: 108 });
    expect(late.rows.some((row) => row.target.name.includes("Преддипломная практика"))).toBe(false);
    expect((await compare({ ...input, targetSemester: 11 })).status).toBe(400);
  });

  it("использует общую нагрузку из плана только после всех семестров дисциплины", async () => {
    const input = {
      sourceProgramId: "mgutm-plan-13409", targetProgramId: "mgutm-plan-13409", mode: "local", completedCourses: [],
    };
    const courseAt = async (targetSemester: number) => {
      const report = comparisonResponseSchema.parse(await (await compare({ ...input, targetSemester })).json());
      return report.rows.find((row) => row.target.name === "История России")?.target;
    };
    expect(await courseAt(1)).toMatchObject({ hours: null });
    expect(await courseAt(2)).toMatchObject({ hours: 216 });
    expect(await courseAt(7)).toMatchObject({ hours: 216 });
  });

  it("проверяет реальный сценарий перевода между программами МГУТУ", async () => {
    const source = official.find(({ program }) => program.id === "mgutm-plan-13409")!;
    const input = {
      sourceProgramId: source.program.id, targetProgramId: "mgutm-plan-13802",
      sourceSemester: 2, mode: "local",
      completedCourses: source.courses.filter(({ semester }) => semester <= 2)
        .map(({ id }) => ({ kind: "catalog", courseId: id })),
    };
    const registration = await register(new Request("http://localhost/api/auth/register", {
      method: "POST", headers: { Origin: "http://localhost", "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Студентка", email: "transfer-check@example.com", password: "Пароль для контрольного сравнения" }),
    }));
    expect(registration.status).toBe(201);
    const cookie = registration.headers.get("set-cookie")!.split(";")[0];
    const { user } = await registration.json();
    const run = async (targetSemester: number) => comparisonResponseSchema.parse(
      await (await compare({ ...input, targetSemester }, cookie)).json(),
    );
    const second = await run(2);
    const third = await run(3);
    const row = (name: string) => third.rows.find(({ target }) => target.name === name);
    expect(second.rows.some(({ target }) => target.name === "Основы программной инженерии")).toBe(false);
    expect(row("Основы программной инженерии")).toMatchObject({
      category: "not_found", match: null, target: { semester: 3, hours: 72 },
    });
    expect(row("Разработка программных приложений")).toMatchObject({
      category: "review_required", target: { hours: 108 }, match: { hours: 108 },
    });
    expect(row("Базы данных")?.target.hours).toBeNull();
    expect((await run(4)).rows.find(({ target }) => target.name === "Базы данных")?.target.hours).toBe(288);
    expect(third.savedId).toBeDefined();
    expect(readComparison(user.id, third.savedId!)).toMatchObject({
      result: { rows: third.rows }, context: { sourceSemester: 2, semester: 3 },
    });
  });

  it("сохраняет отчёт только в кабинете его владельца", async () => {
    const makeAccount = async (email: string) => {
      const response = await register(new Request("http://localhost/api/auth/register", {
        method: "POST", headers: { Origin: "http://localhost", "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Студент", email, password: "Пароль для тестирования отчётов" }),
      }));
      expect(response.status).toBe(201);
      return { cookie: response.headers.get("set-cookie")!.split(";")[0], id: (await response.json()).user.id as string };
    };
    const owner = await makeAccount("owner@example.com");
    const other = await makeAccount("other@example.com");
    const report = comparisonResponseSchema.parse(await (await compare(payload, owner.cookie)).json());
    expect(listComparisons(owner.id)).toHaveLength(1);
    expect(listComparisons(other.id)).toHaveLength(0);
    expect(readComparison(other.id, report.savedId!)).toBeNull();
    expect(readComparison(owner.id, report.savedId!)?.result.rows).toEqual(report.rows);
  });

  it("сопоставляет выбранные предметы из SQLite и ручную запись до целевого семестра", async () => {
    const response = await compare(payload);
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const result = comparisonResponseSchema.parse(await response.json());
    expect(result.rows.map(({ target, match, category }) => [target.id, match?.id ?? null, category])).toEqual([
      ["b-logic", null, "not_found"],
      ["b-math", "a-math", "possible_match"],
      ["b-programming", "manual-1", "review_required"],
    ]);
    expect(result.rows[2].warnings).toEqual([
      "Для пройденной дисциплины темы не указаны.",
      "Для одной или обеих дисциплин часы не указаны.",
    ]);
    expect(result.summary).toEqual({ total: 3, possible_match: 1, review_required: 1, not_found: 1 });
  });

  it("сохраняет все строки при пустом списке пройденных дисциплин", async () => {
    const response = await compare({ ...payload, targetSemester: 2, completedCourses: [] });
    const result = comparisonResponseSchema.parse(await response.json());
    expect(result.rows).toHaveLength(6);
    expect(result.rows.every((row) => row.category === "not_found" && row.match === null)).toBe(true);
    expect(result.rows[0].explanations).toEqual(["Пройденные дисциплины не указаны."]);
  });

  it("отклоняет повтор, чужую дисциплину, семестр за пределами плана и неизвестный режим", async () => {
    for (const input of [
      { ...payload, completedCourses: [payload.completedCourses[0], payload.completedCourses[0]] },
      { ...payload, completedCourses: [{ kind: "catalog", courseId: "b-math" }] },
      { ...payload, targetSemester: 9 },
      { ...payload, mode: "local_fallback" },
    ]) {
      const response = await compare(input);
      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({ error: { code: "BAD_REQUEST" } });
    }
    const unknownProgram = await compare({ ...payload, targetProgramId: "program-missing" });
    expect(unknownProgram.status).toBe(404);
    expect(await unknownProgram.json()).toMatchObject({ error: { code: "NOT_FOUND" } });
  });

  it("добавляет смысловые совпадения, сохраняя проверку часов на сервере", async () => {
    vi.stubEnv("GIGACHAT_CREDENTIALS", "test-key");
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json({ access_token: "test-token" }))
      .mockResolvedValueOnce(Response.json({ choices: [{
        finish_reason: "stop",
        message: { content: JSON.stringify({ pairs: [{
          targetCourse: 1, sourceCourse: 0,
          topics: [{ target: 0, source: 0 }, { target: 1, source: 1 }, { target: 2, source: 2 }],
        }] }) },
      }] }));
    vi.stubGlobal("fetch", fetch);

    const response = await compare({
      ...payload, mode: "hybrid",
      completedCourses: [{ kind: "manual", id: "manual-2", name: "Математический анализ", hours: 108,
        topics: ["Пределы функций и их непрерывность", "Нахождение производных", "Вычисление интегралов"] }],
    });
    expect(response.status).toBe(200);
    const result = comparisonResponseSchema.parse(await response.json());
    expect(result.mode).toBe("hybrid");
    expect(result.rows[1]).toMatchObject({ category: "review_required", match: { id: "manual-2", hours: 108 } });
    expect(result.rows[1].explanations.join(" ")).toContain("ИИ нашёл близкие по смыслу темы");
    expect(result.rows[1].warnings.join(" ")).toContain("36");
    expect(fetch).toHaveBeenCalledTimes(2);
    const message = JSON.parse(JSON.parse(fetch.mock.calls[1][1].body).messages[1].content);
    expect(Object.keys(message.source[0]).sort()).toEqual(["name", "topics"]);
    expect(Object.keys(message.target[0]).sort()).toEqual(["name", "topics"]);
  });

  it("возвращает локальные строки, если провайдер вернул неверный индекс", async () => {
    vi.stubEnv("GIGACHAT_CREDENTIALS", "test-key");
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json({ access_token: "test-token" }))
      .mockResolvedValueOnce(Response.json({ choices: [{
        finish_reason: "stop",
        message: { content: '{"pairs":[{"targetCourse":1,"sourceCourse":0,"topics":[{"target":0,"source":99}]}]}' },
      }] }));
    vi.stubGlobal("fetch", fetch);

    const baseline = await (await compare(payload)).json();
    expect(fetch).not.toHaveBeenCalled();
    const response = await compare({ ...payload, mode: "hybrid" });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ...baseline, mode: "local_fallback" });
  });

  it("не обращается к провайдеру при отсутствии тем или ключа", async () => {
    vi.stubEnv("GIGACHAT_CREDENTIALS", "");
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const missingKey = await compare({ ...payload, mode: "hybrid" });
    expect(await missingKey.json()).toMatchObject({ mode: "local_fallback" });
    const empty = await compare({ ...payload, mode: "hybrid", completedCourses: [] });
    expect(await empty.json()).toMatchObject({ mode: "local", summary: { not_found: 3 } });
    expect(fetch).not.toHaveBeenCalled();
  });
});
