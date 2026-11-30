import "server-only";
import type { ComparisonResponse } from "@/contracts/schemas";
import { fullCourseTopicsWarning, type CourseInPeriod } from "@/lib/course-period";

type ComparisonRow = ComparisonResponse["rows"][number];
export type CompletedCourse = NonNullable<ComparisonRow["match"]> & Pick<CourseInPeriod, "topics" | "topicsCoverFullCourse">;
export type SemanticMatches = ReadonlyMap<number, ReadonlyMap<number, ReadonlySet<number>>>;

type Candidate = {
  targetIndex: number;
  source: CompletedCourse;
  possible: boolean;
  enoughHours: boolean;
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

function aliasKey(normalizedName: string) {
  return normalizedName.split(" ").sort().join(" ");
}

// The dictionary admits candidates. The grade still requires evidence about content and hours.
const nameAliases = [
  ["физика", "общая физика"],
  ["инженерная графика", "инженерная и компьютерная графика"],
  ["физическая культура", "физическая культура и спорт"],
  ["дискретная математика", "дискретная математика и математическая логика"],
  ["дискретная математика", "основы дискретной математики"],
  ["программирование", "программирование и алгоритмизация"],
  ["аналитическая геометрия", "линейная алгебра и аналитическая геометрия"],
  ["дифференциальные уравнения", "интегралы и дифференциальные уравнения"],
].map(([first, second]) => [aliasKey(first), aliasKey(second)]);

function comparePair(
  source: CompletedCourse,
  target: CourseInPeriod,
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
  const sourceName = normalize(source.name);
  const targetName = normalize(target.name);
  const sameName = Boolean(sourceName) && sourceName === targetName;
  const sourceKey = aliasKey(sourceName);
  const targetKey = aliasKey(targetName);
  const alias = nameAliases.some(([first, second]) =>
    (sourceKey === first && targetKey === second) || (sourceKey === second && targetKey === first));
  const similarName = nameSimilarity >= 0.6;

  if (!similarName && !alias && !semanticMatchAdded && !(commonTopics >= 2 && topicCoverage >= 0.5)) return null;

  const explanations: string[] = [];
  const warnings: string[] = [];
  if (sameName) explanations.push("Названия совпадают.");
  else if (alias) explanations.push("Названия сопоставлены по справочнику. Содержание дисциплин проверяется отдельно.");
  else if (similarName) explanations.push("Названия похожи.");
  if (semanticMatchAdded) {
    const topicNames = target.topics.filter((topic) => {
      const normalized = normalize(topic);
      return matchedTopics.has(normalized) && !sourceTopics.has(normalized);
    });
    explanations.push(`ИИ нашёл близкие по смыслу темы ${[...new Set(topicNames)].map((topic) => `«${topic}»`).join(", ")}.`);
  }

  const needsTopicPeriods = source.topicsCoverFullCourse || target.topicsCoverFullCourse;
  const sourceTopicsMissing = !source.topicsCoverFullCourse && sourceTopics.size === 0;
  const targetTopicsMissing = !target.topicsCoverFullCourse && targetTopics.size === 0;
  if (needsTopicPeriods) warnings.push(fullCourseTopicsWarning);

  if (sourceTopicsMissing || targetTopicsMissing) {
    const side = sourceTopicsMissing && targetTopicsMissing ? "обеих дисциплин"
      : sourceTopicsMissing ? "пройденной дисциплины" : "принимающей дисциплины";
    warnings.push(`Для ${side} темы не указаны.`);
  } else if (topicCoverage === 1) {
    explanations.push("Все указанные темы принимающей дисциплины есть в пройденной.");
  } else if (!needsTopicPeriods && commonTopics === 0) {
    warnings.push("Среди указанных тем совпадений не найдено.");
  } else if (!needsTopicPeriods) {
    explanations.push(`Совпавшие темы принимающей дисциплины: ${commonTopics} из ${targetTopics.size}.`);
    const gaps = new Map<string, string>();
    for (const topic of target.topics) {
      const key = normalize(topic);
      if (key && !matchedTopics.has(key)) gaps.set(key, topic);
    }
    const examples = [...gaps.values()].slice(0, 3).map((topic) => `«${topic}»`);
    warnings.push(`Темы, покрытие которых не подтверждено: ${examples.join(", ")}${gaps.size > examples.length ? " и другие" : ""}.`);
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
    targetIndex, source, topicCoverage, nameSimilarity, enoughHours,
    possible: topicCoverage === 1 && enoughHours,
    explanations, warnings,
  };
}

export function compareCourses(
  targetCourses: CourseInPeriod[],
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
    || Number(b.enoughHours) - Number(a.enoughHours)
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
