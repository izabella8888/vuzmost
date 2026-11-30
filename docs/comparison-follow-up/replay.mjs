import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, rmdirSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const { POST } = require("../../src/app/api/comparisons/route.ts");
const { comparisonResponseSchema } = require("../../src/contracts/schemas.ts");
const { courseThrough } = require("../../src/lib/course-period.ts");
const { seedCatalog } = require("../../scripts/seed-catalog.ts");
const { readProgram, withCatalog } = require("../../src/server/catalog.ts");
const demo = require("../../data/demo-catalog.json");
const official = require("../../data/official-catalog.json");
const topicPeriods = require("../../data/official-course-topic-periods.json");

const directory = mkdtempSync(join(tmpdir(), "vuzmost-follow-up-"));
const databasePath = join(directory, "catalog.sqlite");
const previousPath = process.env.VUZMOST_DB_PATH;
const report = {};
const sha256 = (file) => createHash("sha256").update(readFileSync(file)).digest("hex");

try {
  process.env.VUZMOST_DB_PATH = databasePath;
  seedCatalog(databasePath, demo, official);
  const foreignKeyViolations = withCatalog((database) => database.pragma("foreign_key_check"));
  assert.deepEqual(foreignKeyViolations, []);

  for (const [id, periods] of Object.entries(topicPeriods)) {
    const plan = official.find(({ courses }) => courses.some((course) => course.id === id));
    assert.ok(plan);
    const course = withCatalog((database) => readProgram(database, plan.program.id).courses.find((entry) => entry.id === id));
    assert.ok(course?.semesterLoads?.length);
    assert.deepEqual(Object.keys(periods).map(Number), course.semesterLoads.map(({ semester }) => semester));
    assert.deepEqual(new Set(Object.values(periods).flat()), new Set(course.topics));
    const firstSemester = course.semesterLoads[0].semester;
    assert.deepEqual(courseThrough(course, firstSemester, periods).topics, periods[firstSemester]);
  }

  for (const name of ["mai-090304-to-090301", "bmstu-iu7-to-misis-090302"]) {
    const file = new URL(`../comparison-baselines/${name}.json`, import.meta.url);
    const baseline = JSON.parse(readFileSync(file, "utf8"));
    const response = await POST(new Request("http://localhost/api/comparisons", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(baseline.request),
    }));
    assert.equal(response.status, baseline.httpStatus);
    const result = comparisonResponseSchema.parse(await response.json());
    assert.equal(result.mode, baseline.result.mode);
    assert.deepEqual(result.rows.map((row) => row.target.id), baseline.result.rows.map((row) => row.target.id));
    const changedRows = result.rows.flatMap((after, index) => {
      const before = baseline.result.rows[index];
      return JSON.stringify(before) === JSON.stringify(after) ? [] : [{ before, after }];
    });
    report[name] = {
      baselineSha256: sha256(file), request: baseline.request, httpStatus: response.status,
      beforeSummary: baseline.result.summary, changedRows, result,
    };
  }
} finally {
  if (previousPath === undefined) delete process.env.VUZMOST_DB_PATH;
  else process.env.VUZMOST_DB_PATH = previousPath;
  rmSync(databasePath, { force: true });
  rmdirSync(directory);
}

console.log(JSON.stringify({
  hashes: {
    catalog: sha256("data/official-catalog.json"),
    topicPeriods: sha256("data/official-course-topic-periods.json"),
    comparison: sha256("src/server/compare-courses.ts"),
    period: sha256("src/lib/course-period.ts"),
  },
  foreignKeyViolations: 0,
  verifiedTopicPeriodRecords: Object.keys(topicPeriods).length,
  scenarios: report,
}, null, 2));
