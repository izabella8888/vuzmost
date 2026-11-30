import { z } from "zod";

const idSchema = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Нужен стабильный строковый идентификатор.");
const textSchema = z.string().trim().min(1);
const hoursSchema = z.number().int().positive().nullable();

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
  hours: hoursSchema,
  topics: z.array(textSchema),
  outcomes: z.array(textSchema),
  semesterLoads: z.array(z.object({ semester: z.number().int().min(1).max(12), hours: hoursSchema }).strict()).min(1).optional(),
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
    if (course.semesterLoads) {
      const periods = course.semesterLoads.map(({ semester }) => semester);
      const knownSubtotal = course.semesterLoads.reduce((sum, load) => sum + (load.hours ?? 0), 0);
      const incomplete = course.semesterLoads.some(({ hours }) => hours === null);
      const validHours = incomplete
        ? course.hours === null || course.hours > knownSubtotal
        : course.hours === knownSubtotal;
      if (periods[0] !== course.semester || periods.some((semester, i) => semester > program.maxSemester || (i > 0 && semester <= periods[i - 1])) || !validHours) {
        ctx.addIssue({ code: "custom", path: ["courses", index, "semesterLoads"], message: "Некорректная разбивка нагрузки по семестрам." });
      }
    }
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

const completedCourseKindSchema = z.enum(["catalog", "manual"]);
const completedCourseSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("catalog"), courseId: idSchema }).strict(),
  z.object({
    kind: z.literal("manual"),
    id: idSchema,
    name: textSchema,
    hours: hoursSchema,
    topics: z.array(textSchema),
  }).strict(),
]);

export const comparisonRequestSchema = z.object({
  sourceProgramId: idSchema,
  targetProgramId: idSchema,
  sourceSemester: z.number().int().min(1).max(12).optional(),
  targetSemester: z.number().int().min(1).max(12),
  mode: z.enum(["local", "hybrid"]),
  completedCourses: z.array(completedCourseSchema),
}).strict().superRefine(({ completedCourses }, ctx) => {
  const used = new Set<string>();
  completedCourses.forEach((course, index) => {
    const key = course.kind === "catalog" ? `catalog:${course.courseId}` : `manual:${course.id}`;
    if (used.has(key)) {
      ctx.addIssue({ code: "custom", path: ["completedCourses", index], message: "Пройденная дисциплина повторяется." });
    }
    used.add(key);
  });
});

const comparisonCategorySchema = z.enum(["possible_match", "review_required", "not_found"]);
export const assistantContextMaxLength = 64_000;
export const comparisonResponseSchema = z.object({
  mode: z.enum(["local", "hybrid", "local_fallback"]),
  assistantContext: z.string().max(assistantContextMaxLength).optional(),
  savedId: z.uuid().optional(),
  saveFailed: z.literal(true).optional(),
  rows: z.array(z.object({
    target: courseSchema.pick({ id: true, name: true, semester: true, hours: true }),
    match: courseSchema.pick({ id: true, name: true, hours: true }).extend({ kind: completedCourseKindSchema }).nullable(),
    category: comparisonCategorySchema,
    explanations: z.array(textSchema).min(1),
    warnings: z.array(textSchema),
  }).strict()),
  summary: z.object({
    total: z.number().int().nonnegative(),
    possible_match: z.number().int().nonnegative(),
    review_required: z.number().int().nonnegative(),
    not_found: z.number().int().nonnegative(),
  }).strict(),
}).strict();

export const reportQuestionSchema = z.object({
  context: z.string().min(1).max(assistantContextMaxLength),
  question: z.string().trim().min(1).max(500),
}).strict();

export const reportAnswerSchema = z.object({
  answer: textSchema,
  tools: z.array(z.enum(["get_report_row", "get_course_topics"])).max(2),
  mcp: z.object({
    server: z.literal("vuzmost-report"),
    transport: z.literal("in-memory"),
    calls: z.array(z.object({
      name: z.enum(["get_report_row", "get_course_topics"]), courseId: idSchema,
    }).strict()).max(2),
  }).strict().optional(),
  facts: z.array(z.object({
    name: textSchema,
    category: comparisonCategorySchema,
    targetHours: hoursSchema,
    completedHours: hoursSchema,
    missingHours: z.int().nonnegative().nullable(),
  }).strict()).max(2),
}).strict();

export type University = z.infer<typeof universitySchema>;
export type Program = z.infer<typeof programSchema>;
export type Course = z.infer<typeof courseSchema>;
export type Curriculum = z.infer<typeof curriculumSchema>;
export type ProgramDetails = z.infer<typeof programDetailsResponseSchema>;
export type ApiError = z.infer<typeof errorResponseSchema>;
export type ComparisonRequest = z.infer<typeof comparisonRequestSchema>;
export type ComparisonResponse = z.infer<typeof comparisonResponseSchema>;
export type ReportQuestion = z.infer<typeof reportQuestionSchema>;
export type ReportAnswer = z.infer<typeof reportAnswerSchema>;
