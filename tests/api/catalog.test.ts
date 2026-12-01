import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as getHealth } from "../../src/app/api/health/route";
import { GET as getProgram } from "../../src/app/api/programs/[id]/route";
import { GET as getPrograms } from "../../src/app/api/programs/route";
import { GET as getUniversities } from "../../src/app/api/universities/route";
import { programDetailsResponseSchema } from "../../src/contracts/schemas";
import { readOfficialPrograms, withCatalog } from "../../src/server/catalog";
import official from "../../data/official-catalog.json";
import plans from "../../data/demo-catalog.json";
import { seedCatalog } from "../../scripts/seed-catalog";

vi.mock("server-only", () => ({}));

let directory: string;
let databasePath: string;

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), "vuzmost-catalog-"));
  databasePath = join(directory, "catalog.sqlite");
  vi.stubEnv("VUZMOST_DB_PATH", databasePath);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  rmSync(directory, { recursive: true, force: true });
});

function request(path: string) {
  return new Request(`http://localhost${path}`);
}

describe("Подготовка и чтение каталога", () => {
  it("повторяет загрузку без дубликатов, сохраняет сторонние данные и отдаёт дисциплины по контракту", async () => {
    seedCatalog(databasePath, plans);
    const database = new Database(databasePath);
    try {
      database.prepare("INSERT INTO universities VALUES (?, ?)").run("uni-empty", "Вуз без плана");
      seedCatalog(databasePath, plans);
      expect(database.prepare("SELECT COUNT(*) AS count FROM universities").get()).toEqual({ count: 3 });
      expect(database.prepare("SELECT COUNT(*) AS count FROM programs").get()).toEqual({ count: 2 });
      expect(database.prepare("SELECT COUNT(*) AS count FROM courses").get()).toEqual({ count: 24 });
      expect(database.pragma("foreign_key_check")).toEqual([]);
    } finally {
      database.close();
    }

    const health = getHealth(request("/api/health"));
    expect(await health.json()).toEqual({ status: "ok", database: "ok" });
    expect(health.headers.get("Cache-Control")).toBe("no-store");
    for (const { program } of plans) {
      const details = await getProgram(request(`/api/programs/${program.id}`), {
        params: Promise.resolve({ id: program.id }),
      });
      const body = programDetailsResponseSchema.parse(await details.json());
      expect(details.status).toBe(200);
      expect(body.program).toEqual(program);
      expect(body.courses).toHaveLength(12);
      expect(body.courses.some((course) => course.hours === null)).toBe(true);
      expect(body.courses.map((course) => [course.semester, course.id].join(":"))).toEqual(
        body.courses.map((course) => [course.semester, course.id].join(":")).sort(),
      );
    }
  });

  it("сортирует московский каталог по рейтингу и сохраняет доступ к старым планам", async () => {
    seedCatalog(databasePath, plans, official);
    const response = await getUniversities(request("/api/universities")).json();
    const ids = response.items.map((item: { id: string }) => item.id);
    expect(ids.slice(0, 8)).toEqual(["msu", "bmstu", "mephi", "hse", "mgimo", "financial-university", "rudn", "misis"]);
    expect(ids.slice(8, 10)).toEqual(["mai", "miit"]);
    for (const hidden of ["sfi", "idnk", "gasu", "tusur", "tsu", "mipt", "uni-a"]) expect(ids).not.toContain(hidden);
    const archived = official.find(({ program }) => program.universityId === "sfi")!.program.id;
    expect((await getProgram(request(`/api/programs/${archived}`), { params: Promise.resolve({ id: archived }) })).status).toBe(200);
  });

  it("подбирает источники из официальных импортированных программ всех вузов", () => {
    seedCatalog(databasePath, plans);
    expect(withCatalog(readOfficialPrograms)).toEqual({ items: [] });
    seedCatalog(databasePath, plans, official);
    const sources = withCatalog(readOfficialPrograms);
    expect(sources).not.toBeInstanceOf(Response);
    if (sources instanceof Response) return;
    expect(new Map(sources.items.map((program) => [program.id, program.sourceUrl])))
      .toEqual(new Map(official.map(({ program }) => [program.id, program.sourceUrl])));
  });

  it("сохраняет пять планов МАИ и часы из обеих сверок", async () => {
    seedCatalog(databasePath, plans, official);
    const list = await getPrograms(request("/api/programs?universityId=mai")).json();
    expect(list.items).toHaveLength(5);
    const id = "mai-250301-maintenance-full-time-2025";
    const response = await getProgram(request(`/api/programs/${id}`), { params: Promise.resolve({ id }) });
    const { courses } = programDetailsResponseSchema.parse(await response.json());
    expect(courses.find(({ name }) => name === "Математический анализ")).toMatchObject({
      semesterLoads: [{ semester: 1, hours: 144 }, { semester: 2, hours: 144 }],
    });
    expect(courses.find(({ name }) => name === "Общая физика")).toMatchObject({
      semesterLoads: [{ semester: 1, hours: 144 }, { semester: 2, hours: 144 }],
    });
  });

  it("отклоняет некорректную связь и откатывает изменения при ошибке SQLite", () => {
    const wrongLink = structuredClone(plans);
    wrongLink[0].courses[0].programId = plans[1].program.id;
    expect(() => seedCatalog(databasePath, wrongLink)).toThrow();

    seedCatalog(databasePath, plans);
    const database = new Database(databasePath);
    try {
      database.exec(`
        CREATE TRIGGER block_program_update BEFORE UPDATE ON programs
        WHEN OLD.id = 'program-b'
        BEGIN SELECT RAISE(ABORT, 'test rollback'); END
      `);
      const changed = structuredClone(plans);
      changed[0].university.name = "Новое имя";
      expect(() => seedCatalog(databasePath, changed)).toThrow("test rollback");
      expect(database.prepare("SELECT name FROM universities WHERE id = ?").get(plans[0].university.id))
        .toEqual({ name: plans[0].university.name });
    } finally {
      database.close();
    }
  });

  it("различает пустой список, неверные параметры, отсутствующий план и недоступную базу", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const unavailable = getUniversities(request("/api/universities"));
    expect(unavailable.status).toBe(503);
    expect(await unavailable.json()).toEqual({
      error: { code: "DATABASE_UNAVAILABLE", message: "База данных недоступна." },
    });
    seedCatalog(databasePath, plans);

    const empty = getPrograms(request("/api/programs?universityId=uni-missing"));
    expect(empty.status).toBe(200);
    expect(await empty.json()).toEqual({ items: [] });

    for (const query of ["", "?universityId=", "?universityId=UNI", "?universityId=uni-a&universityId=uni-b", "?universityId=uni-a&extra=1"]) {
      const response = getPrograms(request(`/api/programs${query}`));
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({
        error: { code: "BAD_REQUEST", message: "Некорректные параметры запроса." },
      });
    }

    const missing = await getProgram(request("/api/programs/program-missing"), {
      params: Promise.resolve({ id: "program-missing" }),
    });
    expect(missing.status).toBe(404);
    expect(await missing.json()).toEqual({ error: { code: "NOT_FOUND", message: "Программа не найдена." } });
  });
});
