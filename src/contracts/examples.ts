import { curriculumSchema, errorResponseSchema, healthResponseSchema, programDetailsResponseSchema, programsResponseSchema, universitiesResponseSchema } from "./schemas";

// Примеры контракта, не база данных и не подмена API для интерфейса.
export const curriculumExample = curriculumSchema.parse({
  university: { id: "uni-a", name: "Демонстрационный университет А" },
  program: {
    id: "program-a", universityId: "uni-a", name: "Прикладная информатика",
    code: "09.03.03", level: "bachelor", curriculumYear: 2026,
    maxSemester: 8, dataKind: "demo", sourceUrl: null,
  },
  courses: [{
    id: "a-math", programId: "program-a", name: "Математический анализ",
    semester: 1, hours: 144,
    topics: ["Пределы", "Производные", "Интегралы"],
    outcomes: ["Вычислять пределы и производные функций одной переменной"],
  }],
});
export const catalogExamples = {
  health: healthResponseSchema.parse({ status: "ok", database: "ok" }),
  universities: universitiesResponseSchema.parse({ items: [curriculumExample.university] }),
  programs: programsResponseSchema.parse({ items: [curriculumExample.program] }),
  details: programDetailsResponseSchema.parse({ program: curriculumExample.program, courses: curriculumExample.courses }),
  notFound: errorResponseSchema.parse({ error: { code: "NOT_FOUND", message: "Программа не найдена." } }),
};
