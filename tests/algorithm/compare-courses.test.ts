import { describe, expect, it, vi } from "vitest";
import type { Course } from "../../src/contracts/schemas";
import { courseThrough } from "../../src/lib/course-period";
import { compareCourses, type CompletedCourse } from "../../src/server/compare-courses";

vi.mock("server-only", () => ({}));

const target: Course = {
  id: "target-math", programId: "program-b", name: "Математический анализ", semester: 1,
  hours: 144, topics: ["Пределы", "Интегралы"], outcomes: [],
};
const source: CompletedCourse = {
  kind: "catalog", id: "source-math", name: "Математический анализ",
  hours: 144, topics: ["Пределы", "Интегралы"],
};

describe("Локальное сопоставление", () => {
  it("возвращает возможное соответствие при совпавших темах и достаточных часах", () => {
    const { rows } = compareCourses([target], [source]);
    expect(rows[0].category).toBe("possible_match");
    expect(rows[0].match?.id).toBe(source.id);
  });

  it("отправляет предметы с одинаковым названием и разными темами на проверку", () => {
    const { rows } = compareCourses([target], [{ ...source, topics: ["Графы", "Комбинаторика"] }]);
    expect(rows[0].category).toBe("review_required");
    expect(rows[0].warnings).toContain("Среди указанных тем совпадений не найдено.");
  });

  it("оставляет пару на проверке, пока выбран только фрагмент курса с общим списком тем", () => {
    const twoSemesters = {
      ...target, hours: 288,
      semesterLoads: [{ semester: 1, hours: 144 }, { semester: 2, hours: 144 }],
    };
    const firstSemester = courseThrough(twoSemesters, 1)!;
    expect(firstSemester).toMatchObject({ hours: 144, topics: [] });
    for (const [required, completed] of [
      [firstSemester, source],
      [target, { ...firstSemester, id: source.id, kind: "catalog" as const }],
    ] as const) {
      const { rows } = compareCourses([required], [completed]);
      expect(rows[0]).toMatchObject({ category: "review_required", target: { hours: 144 }, match: { hours: 144 } });
      expect(rows[0].warnings).toContain("Темы указаны за весь курс. Для выбранных семестров нужна разбивка по темам.");
    }
    const fullCourse = courseThrough(twoSemesters, 2)!;
    const { rows } = compareCourses([fullCourse], [{ ...source, hours: 288 }]);
    expect(rows[0].category).toBe("possible_match");
  });

  it("объясняет нехватку часов", () => {
    const { rows } = compareCourses([target], [{ ...source, hours: 108 }]);
    expect(rows[0].category).toBe("review_required");
    expect(rows[0].warnings.join(" ")).toContain("36");
  });

  it.each([true, false])("сообщает о разных пробелах в темах с двух сторон (неполный источник: %s)", (partialSource) => {
    const course = { ...target, hours: 288, semesterLoads: [{ semester: 1, hours: 144 }, { semester: 2, hours: 144 }] };
    const partial = courseThrough(course, 1)!;
    const required = partialSource ? { ...target, topics: [] } : partial;
    const completed: CompletedCourse = partialSource
      ? { ...partial, id: source.id, kind: "catalog" }
      : { ...source, topics: [] };
    const { rows } = compareCourses([required], [completed]);
    expect(rows[0].category).toBe("review_required");
    expect(rows[0].warnings).toEqual([
      "Темы указаны за весь курс. Для выбранных семестров нужна разбивка по темам.",
      `Для ${partialSource ? "принимающей" : "пройденной"} дисциплины темы не указаны.`,
    ]);
  });

  it("сравнивает подтверждённые темы первого семестра и исключает будущие темы", () => {
    const course = {
      ...target, hours: 288, semesterLoads: [{ semester: 1, hours: 144 }, { semester: 2, hours: 144 }],
    };
    const topicPeriods = { 1: ["Пределы"], 2: ["Интегралы"] };
    const required = courseThrough(course, 1, topicPeriods)!;
    expect(required).toMatchObject({ hours: 144, topics: ["Пределы"] });
    expect(compareCourses([required], [{ ...source, topics: ["Пределы"] }]).rows[0].category).toBe("possible_match");
    expect(compareCourses([required], [{ ...source, topics: ["Интегралы"] }]).rows[0].category).toBe("review_required");
    expect(courseThrough(course, 1, { 1: ["Пределы"] })).toMatchObject({ topics: [], topicsCoverFullCourse: true });
    expect(courseThrough(course, 1, { 1: ["Пределы"], 2: ["Графы"] })).toMatchObject({
      topics: [], topicsCoverFullCourse: true,
    });
  });

  it("при одинаковом содержании и названии предпочитает кандидата с подтверждённо достаточными часами", () => {
    const completed = [
      { ...source, id: "a-short", hours: 108, topics: ["Пределы"] },
      { ...source, id: "b-unknown", hours: null, topics: ["Пределы"] },
      { ...source, id: "c-adequate", hours: 144, topics: ["Пределы"] },
    ];
    for (const candidates of [completed, [...completed].reverse()]) {
      const { rows } = compareCourses([target], candidates);
      expect(rows[0]).toMatchObject({ category: "review_required", match: { id: "c-adequate" } });
    }
  });

  it("различает неизвестные темы и отсутствие пары", () => {
    const incomplete = compareCourses([target], [{ ...source, topics: [], hours: null }]);
    expect(incomplete.rows[0].category).toBe("review_required");
    expect(incomplete.rows[0].warnings).toHaveLength(2);
    const unrelated = compareCourses([target], [{ ...source, name: "История", topics: ["Средние века"] }]);
    expect(unrelated.rows[0]).toMatchObject({ category: "not_found", match: null });
  });

  it("использует пройденную дисциплину один раз и сохраняет конфликтующую целевую строку", () => {
    const another = { ...target, id: "target-other", hours: 180 };
    const { rows, summary } = compareCourses([another, target], [source]);
    expect(rows[0]).toMatchObject({ category: "review_required", match: null });
    expect(rows[1]).toMatchObject({ category: "possible_match", match: { id: source.id } });
    expect(summary).toEqual({ total: 2, possible_match: 1, review_required: 1, not_found: 0 });
  });

  it("использует варианты названий для поиска пары и отдельно проверяет содержание", () => {
    const physics = { ...target, name: "Физика", topics: [] };
    const generalPhysics = { ...source, name: "Общая физика", topics: ["Механика"] };
    const { rows } = compareCourses([physics], [generalPhysics]);
    expect(rows[0]).toMatchObject({ category: "review_required", match: { name: "Общая физика" } });
    expect(rows[0].warnings).toContain("Для принимающей дисциплины темы не указаны.");
    const unrelated = compareCourses([physics], [{ ...generalPhysics, name: "Физическая культура" }]);
    expect(unrelated.rows[0]).toMatchObject({ category: "not_found", match: null });
  });

  it.each([
    ["Инженерная графика", "Компьютерная и инженерная графика"],
    ["Дискретная математика", "Основы дискретной математики"],
    ["Программирование", "Программирование и алгоритмизация"],
  ])("предлагает для проверки пару «%s» → «%s» с неизвестными темами", (sourceName, targetName) => {
    const { rows } = compareCourses(
      [{ ...target, name: targetName, topics: [] }],
      [{ ...source, name: sourceName, topics: [] }],
    );
    expect(rows[0]).toMatchObject({ category: "review_required", match: { id: source.id } });
    expect(rows[0].warnings).toContain("Для обеих дисциплин темы не указаны.");
  });

  it("не сближает разные курсы по одному общему слову", () => {
    const { rows } = compareCourses(
      [{ ...target, name: "Web-технологии", topics: ["Сетевые протоколы"] }],
      [{ ...source, name: "Информационные технологии", topics: ["Офисные приложения"] }],
    );
    expect(rows[0]).toMatchObject({ category: "not_found", match: null });
  });
});
