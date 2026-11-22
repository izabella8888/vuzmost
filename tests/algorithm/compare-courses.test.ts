import { describe, expect, it, vi } from "vitest";
import type { Course } from "../../src/contracts/schemas";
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

  it("объясняет нехватку часов", () => {
    const { rows } = compareCourses([target], [{ ...source, hours: 108 }]);
    expect(rows[0].category).toBe("review_required");
    expect(rows[0].warnings.join(" ")).toContain("36");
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
});
