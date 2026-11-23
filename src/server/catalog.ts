import "server-only";
import Database from "better-sqlite3";
import {
  programDetailsResponseSchema,
  programsResponseSchema,
  universitiesResponseSchema,
} from "@/contracts/schemas";
import { catalogDatabasePath } from "./database-path";

const errors = {
  400: { code: "BAD_REQUEST", message: "Некорректные параметры запроса." },
  404: { code: "NOT_FOUND", message: "Программа не найдена." },
  500: { code: "INTERNAL_ERROR", message: "Не удалось обработать запрос." },
  503: { code: "DATABASE_UNAVAILABLE", message: "База данных недоступна." },
} as const;

export function catalogJson(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export function catalogError(status: keyof typeof errors) {
  return catalogJson({ error: errors[status] }, status);
}

const unavailableCodes = /^SQLITE_(BUSY|CANTOPEN|CORRUPT|IOERR|LOCKED|NOTADB|PERM|PROTOCOL|READONLY)(_|$)/;

export function withCatalog<T>(read: (database: Database.Database) => T): T | Response {
  let database: Database.Database;
  try {
    database = new Database(catalogDatabasePath(), { readonly: true, fileMustExist: true });
  } catch (error) {
    console.error("Не удалось открыть базу каталога:", error);
    return catalogError(503);
  }

  try {
    return database.transaction(() => {
      const tables = database.prepare(`
        SELECT COUNT(*) AS count FROM sqlite_schema
        WHERE type = 'table' AND name IN ('universities', 'programs', 'courses')
      `).get() as { count: number };
      if (tables.count !== 3) return catalogError(503);
      return read(database);
    })();
  } catch (error) {
    console.error("Не удалось прочитать каталог:", error);
    const unavailable = error instanceof Database.SqliteError && unavailableCodes.test(error.code);
    return catalogError(unavailable ? 503 : 500);
  } finally {
    database.close();
  }
}

const programColumns = `
  id, university_id AS universityId, name, code, level, curriculum_year AS curriculumYear,
  max_semester AS maxSemester, data_kind AS dataKind, source_url AS sourceUrl
`;

export function readUniversities(database: Database.Database) {
  const items = database.prepare("SELECT id, name FROM universities ORDER BY id").all();
  return universitiesResponseSchema.parse({ items });
}

export function readPrograms(database: Database.Database, universityId: string) {
  const items = database.prepare(`
    SELECT ${programColumns} FROM programs WHERE university_id = ? ORDER BY id
  `).all(universityId);
  return programsResponseSchema.parse({ items });
}

type CourseRow = {
  id: string;
  programId: string;
  name: string;
  semester: number;
  hours: number | null;
  topics: string;
  outcomes: string;
};

export function readProgram(database: Database.Database, id: string) {
  const program = database.prepare(`SELECT ${programColumns} FROM programs WHERE id = ?`).get(id);
  if (!program) return null;

  const rows = database.prepare<[string], CourseRow>(`
    SELECT id, program_id AS programId, name, semester, hours, topics, outcomes
    FROM courses WHERE program_id = ? ORDER BY semester, id
  `).all(id);
  const courses = rows.map(({ topics, outcomes, ...course }) => ({
    ...course,
    topics: JSON.parse(topics),
    outcomes: JSON.parse(outcomes),
  }));
  return programDetailsResponseSchema.parse({ program, courses });
}
