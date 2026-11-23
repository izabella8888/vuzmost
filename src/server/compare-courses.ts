import "server-only";
import type { ComparisonResponse, Course } from "@/contracts/schemas";

type ComparisonRow = ComparisonResponse["rows"][number];
export type CompletedCourse = NonNullable<ComparisonRow["match"]> & Pick<Course, "topics">;
export type SemanticMatches = ReadonlyMap<number, ReadonlyMap<number, ReadonlySet<number>>>;

type Candidate = {
  targetIndex: number;
  source: CompletedCourse;
  possible: boolean;
  topicCoverage: number;
  nameSimilarity: number;
  explanations: string[];
  warnings: string[];
};

function normalize(text: string) {
  return text.normalize("NFKC").toLowerCase().replace(/ё/g, "е")
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function words(text: string) {
  return new Set(normalize(text).split(" ").filter(Boolean));
}

function compareNames(sourceName: string, targetName: string) {
  const source = words(sourceName);
  const target = words(targetName);
  const common = [...target].filter((word) => source.has(word)).length;
  return common / (new Set([...source, ...target]).size || 1);
}

function comparePair(
  source: CompletedCourse,
  target: Course,
  targetIndex: number,
  semanticTopics?: ReadonlySet<number>,
): Candidate | null {
  const nameSimilarity = compareNames(source.name, target.name);
  const sourceTopics = new Set(source.topics.map(normalize).filter(Boolean));
  const targetTopics = new Set(target.topics.map(normalize).filter(Boolean));
  const matchedTopics = new Set([...targetTopics].filter((topic) => sourceTopics.has(topic)));
  const exactMatches = matchedTopics.size;
  for (const index of semanticTopics ?? []) {
    const topic = normalize(target.topics[index]);
    if (topic) matchedTopics.add(topic);
  }
  const commonTopics = matchedTopics.size;
  const semanticMatchAdded = commonTopics > exactMatches;
  const topicCoverage = commonTopics / (targetTopics.size || 1);
  const sameName = Boolean(normalize(source.name)) && normalize(source.name) === normalize(target.name);
  const similarName = nameSimilarity >= 0.6;

  if (!similarName && !semanticMatchAdded && !(commonTopics >= 2 && topicCoverage >= 0.5)) return null;

  const explanations: string[] = [];
  const warnings: string[] = [];
  if (sameName) explanations.push("Названия совпадают.");
  else if (similarName) explanations.push("Названия похожи.");
  if (semanticMatchAdded) {
    const topicNames = target.topics.filter((topic) => {
      const normalized = normalize(topic);
      return matchedTopics.has(normalized) && !sourceTopics.has(normalized);
    });
    explanations.push(`ИИ нашёл близкие по смыслу темы ${[...new Set(topicNames)].map((topic) => `«${topic}»`).join(", ")}.`);
  }

  if (sourceTopics.size === 0 || targetTopics.size === 0) {
    warnings.push("Для одной или обеих дисциплин темы не указаны.");
  } else if (topicCoverage === 1) {
    explanations.push("Все указанные темы принимающей дисциплины есть в пройденной.");
  } else if (commonTopics === 0) {
    warnings.push("Среди указанных тем совпадений не найдено.");
  } else {
    explanations.push(`Совпавшие темы принимающей дисциплины: ${commonTopics} из ${targetTopics.size}.`);
    warnings.push("Часть тем принимающей дисциплины требует проверки.");
  }

  const enoughHours = source.hours !== null && target.hours !== null && source.hours >= target.hours;
  if (source.hours === null || target.hours === null) {
    warnings.push("Для одной или обеих дисциплин часы не указаны.");
  } else if (!enoughHours) {
    warnings.push(`В пройденной дисциплине меньше часов. Разница в академических часах: ${target.hours - source.hours}.`);
  } else {
    explanations.push("Объём пройденной дисциплины покрывает требуемые часы.");
  }

  return {
    targetIndex, source, topicCoverage, nameSimilarity,
    possible: topicCoverage === 1 && enoughHours,
    explanations, warnings,
  };
}

export function compareCourses(
  targetCourses: Course[],
  completedCourses: CompletedCourse[],
  semanticMatches?: SemanticMatches,
): ComparisonResponse {
  const candidates: Candidate[] = [];
  targetCourses.forEach((target, index) => {
    for (const [sourceIndex, source] of completedCourses.entries()) {
      const candidate = comparePair(source, target, index, semanticMatches?.get(index)?.get(sourceIndex));
      if (candidate) candidates.push(candidate);
    }
  });
  candidates.sort((a, b) => Number(b.possible) - Number(a.possible)
    || b.topicCoverage - a.topicCoverage
    || b.nameSimilarity - a.nameSimilarity
    || a.targetIndex - b.targetIndex
    || a.source.kind.localeCompare(b.source.kind)
    || a.source.id.localeCompare(b.source.id));

  const targetsWithCandidates = new Set(candidates.map(({ targetIndex }) => targetIndex));
  const assignments = new Map<number, Candidate>();
  const usedCourses = new Set<string>();
  for (const candidate of candidates) {
    const key = `${candidate.source.kind}:${candidate.source.id}`;
    if (assignments.has(candidate.targetIndex) || usedCourses.has(key)) continue;
    assignments.set(candidate.targetIndex, candidate);
    usedCourses.add(key);
  }

  const summary: ComparisonResponse["summary"] = {
    total: targetCourses.length, possible_match: 0, review_required: 0, not_found: 0,
  };
  const rows = targetCourses.map(({ id, name, semester, hours }, index): ComparisonRow => {
    const target = { id, name, semester, hours };
    const candidate = assignments.get(index);
    if (candidate) {
      const { kind, id, name, hours } = candidate.source;
      const category = candidate.possible ? "possible_match" : "review_required";
      summary[category]++;
      return {
        target, match: { kind, id, name, hours }, category,
        explanations: candidate.explanations, warnings: candidate.warnings,
      };
    }
    if (targetsWithCandidates.has(index)) {
      summary.review_required++;
      return {
        target, match: null, category: "review_required",
        explanations: ["Подходящая пройденная дисциплина уже сопоставлена с другой строкой."],
        warnings: ["Для этой дисциплины нужна ручная проверка."],
      };
    }
    summary.not_found++;
    return {
      target, match: null, category: "not_found",
      explanations: [completedCourses.length === 0
        ? "Пройденные дисциплины не указаны."
        : "Среди отмеченных дисциплин подходящая пара не найдена."],
      warnings: [],
    };
  });
  return { mode: semanticMatches ? "hybrid" : "local", rows, summary };
}
