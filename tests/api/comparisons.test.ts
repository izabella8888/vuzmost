import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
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
});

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
      { ...payload, mode: "hybrid" },
    ]) {
      const response = await compare(input);
      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({ error: { code: "BAD_REQUEST" } });
    }
    const unknownProgram = await compare({ ...payload, targetProgramId: "program-missing" });
    expect(unknownProgram.status).toBe(404);
    expect(await unknownProgram.json()).toMatchObject({ error: { code: "NOT_FOUND" } });
  });
});
