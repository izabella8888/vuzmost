import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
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
  seedCatalog(path, plans);
  vi.stubEnv("VUZMOST_DB_PATH", path);
  vi.stubEnv("GIGACHAT_CREDENTIALS", "");
});

afterEach(() => vi.unstubAllGlobals());

afterAll(() => {
  vi.unstubAllEnvs();
  rmSync(directory, { recursive: true, force: true });
});

function compare(input: unknown) {
  return POST(new Request("http://localhost/api/comparisons", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  }));
}

describe("POST /api/comparisons", () => {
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
      "Для одной или обеих дисциплин темы не указаны.",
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
