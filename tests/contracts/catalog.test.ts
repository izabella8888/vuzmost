import { describe, expect, it } from "vitest";
import { catalogExamples, curriculumExample } from "../../src/contracts/examples";
import { courseSchema, curriculumSchema, programDetailsResponseSchema, programsResponseSchema } from "../../src/contracts/schemas";

describe("Договорённости каталога", () => {
  it("принимает неизвестные часы и отсутствие сведений о содержании", () => {
    expect(courseSchema.safeParse({ ...curriculumExample.courses[0], hours: null, topics: [], outcomes: [] }).success).toBe(true);
  });
  it.each([0, -1, 1.5])("отклоняет недопустимый объём часов %s", (hours) => {
    expect(courseSchema.safeParse({ ...curriculumExample.courses[0], hours }).success).toBe(false);
  });
  it("отклоняет повторяющиеся идентификаторы", () => {
    expect(curriculumSchema.safeParse({ ...curriculumExample, courses: [...curriculumExample.courses, ...curriculumExample.courses] }).success).toBe(false);
  });
  it("отклоняет дисциплину другой программы и недопустимый семестр", () => {
    for (const change of [{ programId: "other-program" }, { semester: 9 }]) {
      expect(curriculumSchema.safeParse({ ...curriculumExample, courses: [{ ...curriculumExample.courses[0], ...change }] }).success).toBe(false);
    }
  });
  it("принимает пустой список программ", () => {
    expect(programsResponseSchema.parse({ items: [] })).toEqual({ items: [] });
  });
  it("не принимает старую форму ответа вместо {program, courses}", () => {
    expect(programDetailsResponseSchema.safeParse({ ...catalogExamples.details.program, courses: [] }).success).toBe(false);
  });
});
