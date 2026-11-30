import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Run from the project root with node --conditions=react-server --require tsx/cjs.
const require = createRequire(import.meta.url);
const { courseThrough } = require("../../src/lib/course-period.ts");
const { compareCourses } = require("../../src/server/compare-courses.ts");
const { seedCatalog } = require("../../scripts/seed-catalog.ts");
const { readProgram, withCatalog } = require("../../src/server/catalog.ts");
const { POST } = require("../../src/app/api/comparisons/route.ts");
const demo = require("../../data/demo-catalog.json");
const official = require("../../data/official-catalog.json");

const scenarios = {
  "mai-090304-to-090301": {
    "b1-08": ["b1-06"],
    "b1-40": ["b1-41"],
    "b1-21": ["b1-18"],
    "b1-11": ["b1-09"],
    "b1-32": ["b1-53"],
  },
  "bmstu-iu7-to-misis-090302": {
    "course-8": ["course-2", "course-31"],
    "course-14": ["course-11"],
    "course-11": ["course-5", "course-32", "course-34"],
    "course-7": ["course-1", "course-4", "course-7", "course-9"],
    "course-15": ["course-24"],
  },
};

function sha256(path) {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

// Reconstruct the two local metrics for inspection. Admission and classification
// come from the real algorithm, run with one source and one target at a time.
function normalize(text) {
  return text.normalize("NFKC").toLowerCase().replace(/ё/g, "е")
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function pairEvidence(target, source) {
  const sourceWords = new Set(normalize(source.name).split(" ").filter(Boolean));
  const targetWords = new Set(normalize(target.name).split(" ").filter(Boolean));
  const matchedWords = [...targetWords].filter((word) => sourceWords.has(word));
  const sourceTopics = new Set(source.topics.map(normalize).filter(Boolean));
  const targetTopics = new Set(target.topics.map(normalize).filter(Boolean));
  const matchedTopics = [...targetTopics].filter((topic) => sourceTopics.has(topic));
  const { rows: [pair] } = compareCourses([target], [source]);
  return {
    sourceId: source.id,
    matchedNameWords: matchedWords,
    nameSimilarity: matchedWords.length / (new Set([...sourceWords, ...targetWords]).size || 1),
    matchedNormalizedTopics: matchedTopics,
    targetTopicCountInPeriod: targetTopics.size,
    topicCoverageAsComputed: matchedTopics.length / (targetTopics.size || 1),
    isolatedCategory: pair.category,
  };
}

function courseEvidence(course, projected, limit) {
  const loads = course.semesterLoads ?? null;
  return {
    id: course.id, name: course.name, limit, hoursInPeriod: projected.hours,
    catalogHours: course.hours, catalogSemesterLoads: loads,
    courseSemesters: loads?.map(({ semester }) => semester) ?? [course.semester],
    catalogTopics: course.topics, topicsCompared: projected.topics,
    catalogTopicsScope: course.topics.length ? "whole course (no topic-by-semester field)" : "unknown",
    topicsExcludedForPartialPeriod: projected.topicsCoverFullCourse === true,
  };
}

const temporaryDirectory = mkdtempSync(join(tmpdir(), "vuzmost-diagnostics-"));
const previousPath = process.env.VUZMOST_DB_PATH;
const report = {};
try {
  process.env.VUZMOST_DB_PATH = join(temporaryDirectory, "catalog.sqlite");
  seedCatalog(process.env.VUZMOST_DB_PATH, demo, official);
  for (const [name, selected] of Object.entries(scenarios)) {
    const savedFile = new URL(`../comparison-baselines/${name}.json`, import.meta.url);
    const baseline = JSON.parse(readFileSync(savedFile, "utf8"));
    const { request, result, version } = baseline;
    const algorithmSha256 = sha256("src/server/compare-courses.ts");
    const periodSha256 = sha256("src/lib/course-period.ts");
    assert.equal(algorithmSha256, version.comparisonSha256);
    assert.equal(periodSha256, version.periodSha256);

    const response = await POST(new Request("http://localhost/api/comparisons", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(request),
    }));
    assert.equal(response.status, baseline.httpStatus);
    assert.deepEqual(await response.json(), result);

    const programs = withCatalog((database) => ({
      source: readProgram(database, request.sourceProgramId),
      target: readProgram(database, request.targetProgramId),
    }));
    assert.ok(programs.source && programs.target);
    const sourceById = new Map(programs.source.courses.map((course) => [course.id, course]));
    const completed = request.completedCourses.map(({ kind, courseId }) => {
      assert.equal(kind, "catalog");
      const course = courseThrough(sourceById.get(courseId), request.sourceSemester);
      assert.ok(course);
      return { ...course, kind };
    });
    const targets = programs.target.courses.flatMap((course) => courseThrough(course, request.targetSemester) ?? []);
    const targetById = new Map(programs.target.courses.map((course) => [course.id, course]));
    assert.deepEqual(compareCourses(targets, completed), result);

    const admittedPairs = targets.flatMap((target) => completed.flatMap((source) => {
      const pair = pairEvidence(target, source);
      return pair.isolatedCategory === "not_found" ? [] : [{ targetId: target.id, ...pair }];
    }));
    const count = (field) => Object.fromEntries(
      [...new Set(admittedPairs.map((pair) => pair[field]))].map((id) => [
        id, admittedPairs.filter((pair) => pair[field] === id).length,
      ]),
    );
    report[name] = {
      version, algorithmSha256, periodSha256,
      currentCatalogSha256: sha256("data/official-catalog.json"),
      baselineFileSha256: sha256(savedFile),
      request, httpStatus: response.status, matchesBaselineExactly: true, summary: result.summary,
      totalPairsProbed: targets.length * completed.length,
      targetsWithCompetingSources: Object.entries(count("targetId")).filter(([, n]) => n > 1),
      sourcesWithCompetingTargets: Object.entries(count("sourceId")).filter(([, n]) => n > 1),
      admittedPairs,
      selectedRows: Object.entries(selected).map(([targetSuffix, sourceSuffixes]) => {
        const targetId = `${request.targetProgramId}-${targetSuffix}`;
        const target = targets.find(({ id }) => id === targetId);
        const row = result.rows.find(({ target: entry }) => entry.id === targetId);
        assert.ok(target && row);
        return {
          row, target: courseEvidence(targetById.get(targetId), target, request.targetSemester),
          inspectedSources: sourceSuffixes.map((sourceSuffix) => {
            const sourceId = `${request.sourceProgramId}-${sourceSuffix}`;
            const source = completed.find(({ id }) => id === sourceId);
            assert.ok(source);
            return {
              course: courseEvidence(sourceById.get(sourceId), source, request.sourceSemester),
              pair: pairEvidence(target, source),
            };
          }),
        };
      }),
    };
  }
} finally {
  if (previousPath === undefined) delete process.env.VUZMOST_DB_PATH;
  else process.env.VUZMOST_DB_PATH = previousPath;
  rmSync(temporaryDirectory, { recursive: true, force: true });
}
console.log(JSON.stringify(report, null, 2));
