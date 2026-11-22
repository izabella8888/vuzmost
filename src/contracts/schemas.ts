import { z } from "zod";

const idSchema = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Нужен стабильный строковый идентификатор.");
const textSchema = z.string().trim().min(1);

export const universitySchema = z.object({ id: idSchema, name: textSchema }).strict();
export const programSchema = z.object({
  id: idSchema,
  universityId: idSchema,
  name: textSchema,
  code: z.string().regex(/^\d{2}\.\d{2}\.\d{2}$/),
  level: z.enum(["bachelor", "specialist", "master"]),
  curriculumYear: z.number().int().min(1900).max(2100),
  maxSemester: z.number().int().min(1).max(12),
  dataKind: z.enum(["demo", "official"]),
  sourceUrl: z.url().nullable(),
}).strict().superRefine((program, ctx) => {
  if (program.dataKind === "demo" && program.sourceUrl !== null) {
    ctx.addIssue({ code: "custom", path: ["sourceUrl"], message: "У демонстрационной программы sourceUrl должен быть null." });
  }
  if (program.dataKind === "official" && program.sourceUrl === null) {
    ctx.addIssue({ code: "custom", path: ["sourceUrl"], message: "Для официального плана необходим источник." });
  }
});
export const courseSchema = z.object({
  id: idSchema,
  programId: idSchema,
  name: textSchema,
  semester: z.number().int().min(1).max(12),
  hours: z.number().int().positive().nullable(),
  topics: z.array(textSchema),
  outcomes: z.array(textSchema),
}).strict();

export const curriculumSchema = z.object({
  university: universitySchema,
  program: programSchema,
  courses: z.array(courseSchema),
}).strict().superRefine(({ university, program, courses }, ctx) => {
  if (program.universityId !== university.id) {
    ctx.addIssue({ code: "custom", path: ["program", "universityId"], message: "Программа относится к другому вузу." });
  }
  const ids = new Set<string>();
  courses.forEach((course, index) => {
    if (ids.has(course.id)) ctx.addIssue({ code: "custom", path: ["courses", index, "id"], message: "Идентификатор дисциплины повторяется." });
    ids.add(course.id);
    if (course.programId !== program.id) ctx.addIssue({ code: "custom", path: ["courses", index, "programId"], message: "Дисциплина относится к другой программе." });
    if (course.semester > program.maxSemester) ctx.addIssue({ code: "custom", path: ["courses", index, "semester"], message: "Семестр превышает длительность программы." });
  });
});

export const programsQuerySchema = z.object({ universityId: idSchema }).strict();
export const programParamsSchema = z.object({ id: idSchema }).strict();
export const healthResponseSchema = z.object({ status: z.literal("ok"), database: z.literal("ok") }).strict();
export const universitiesResponseSchema = z.object({ items: z.array(universitySchema) }).strict();
export const programsResponseSchema = z.object({ items: z.array(programSchema) }).strict();
export const programDetailsResponseSchema = z.object({ program: programSchema, courses: z.array(courseSchema) }).strict().superRefine(({ program, courses }, ctx) => {
  const ids = new Set<string>();
  courses.forEach((course, index) => {
    if (course.programId !== program.id || course.semester > program.maxSemester || ids.has(course.id)) {
      ctx.addIssue({ code: "custom", path: ["courses", index], message: "Дисциплина не согласована с программой или её идентификатор повторяется." });
    }
    ids.add(course.id);
  });
});
export const errorResponseSchema = z.object({ error: z.object({
  code: z.enum(["BAD_REQUEST", "NOT_FOUND", "DATABASE_UNAVAILABLE", "INTERNAL_ERROR"]),
  message: textSchema,
}).strict() }).strict();

export type University = z.infer<typeof universitySchema>;
export type Program = z.infer<typeof programSchema>;
export type Course = z.infer<typeof courseSchema>;
export type Curriculum = z.infer<typeof curriculumSchema>;
export type ProgramDetails = z.infer<typeof programDetailsResponseSchema>;
export type ApiError = z.infer<typeof errorResponseSchema>;
