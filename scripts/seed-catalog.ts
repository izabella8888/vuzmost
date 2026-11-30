import { mkdirSync, readFileSync } from "node:fs";
import { dirname } from "node:path";
import Database from "better-sqlite3";
import { z } from "zod";
import { curriculumSchema } from "../src/contracts/schemas";

const demoCatalogSchema = z.array(curriculumSchema).length(2).superRefine((plans, context) => {
  const universities = new Set<string>();
  const programs = new Set<string>();
  const courses = new Set<string>();

  plans.forEach((plan, index) => {
    if (universities.has(plan.university.id)) {
      context.addIssue({ code: "custom", path: [index, "university", "id"], message: "Вуз уже есть в каталоге." });
    }
    universities.add(plan.university.id);
    if (programs.has(plan.program.id)) {
      context.addIssue({ code: "custom", path: [index, "program", "id"], message: "Программа уже есть в каталоге." });
    }
    programs.add(plan.program.id);
    if (plan.program.dataKind !== "demo") {
      context.addIssue({ code: "custom", path: [index, "program", "dataKind"], message: "Ожидается демонстрационный план." });
    }
    if (plan.courses.length !== 12) {
      context.addIssue({ code: "custom", path: [index, "courses"], message: "Нужно ровно 12 дисциплин." });
    }
    plan.courses.forEach((course, courseIndex) => {
      if (courses.has(course.id)) {
        context.addIssue({ code: "custom", path: [index, "courses", courseIndex, "id"], message: "Дисциплина уже есть в каталоге." });
      }
      courses.add(course.id);
    });
  });
});

export function seedCatalog(databasePath: string, input: unknown, official: unknown = []) {
  const plans = [...demoCatalogSchema.parse(input), ...z.array(curriculumSchema.refine((plan) => plan.program.dataKind === "official")).parse(official)];
  const schema = readFileSync(new URL("../db/schema.sql", import.meta.url), "utf8");
  mkdirSync(dirname(databasePath), { recursive: true });
  const database = new Database(databasePath);

  try {
    database.pragma("foreign_keys = ON");
    database.transaction(() => {
      database.exec(schema);
      const saveUniversity = database.prepare(`
        INSERT INTO universities (id, name) VALUES (@id, @name)
        ON CONFLICT (id) DO UPDATE SET name = excluded.name
      `);
      const saveProgram = database.prepare(`
        INSERT INTO programs (id, university_id, name, code, level, curriculum_year, max_semester, data_kind, source_url)
        VALUES (@id, @universityId, @name, @code, @level, @curriculumYear, @maxSemester, @dataKind, @sourceUrl)
        ON CONFLICT (id) DO UPDATE SET university_id = excluded.university_id, name = excluded.name,
          code = excluded.code, level = excluded.level, curriculum_year = excluded.curriculum_year,
          max_semester = excluded.max_semester, data_kind = excluded.data_kind, source_url = excluded.source_url
      `);
      const saveCourse = database.prepare(`
        INSERT INTO courses (id, program_id, name, semester, hours, topics, outcomes)
        VALUES (@id, @programId, @name, @semester, @hours, @topics, @outcomes)
        ON CONFLICT (id) DO UPDATE SET program_id = excluded.program_id, name = excluded.name,
          semester = excluded.semester, hours = excluded.hours, topics = excluded.topics, outcomes = excluded.outcomes
      `);
      const saveLoads = database.prepare("INSERT INTO course_semester_loads (course_id, loads) VALUES (?, ?) ON CONFLICT (course_id) DO UPDATE SET loads = excluded.loads");
      const clearLoads = database.prepare("DELETE FROM course_semester_loads WHERE course_id = ?");
      for (const { university, program, courses } of plans) {
        saveUniversity.run(university);
        saveProgram.run(program);
        for (const course of courses) {
          const { semesterLoads, ...base } = course;
          saveCourse.run({ ...base, topics: JSON.stringify(course.topics), outcomes: JSON.stringify(course.outcomes) });
          if (semesterLoads) saveLoads.run(course.id, JSON.stringify(semesterLoads));
          else clearLoads.run(course.id);
        }
      }
    }).immediate();
  } finally {
    database.close();
  }
}
