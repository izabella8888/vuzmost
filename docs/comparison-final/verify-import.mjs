import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, rmdirSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const { seedCatalog } = require("../../scripts/seed-catalog.ts");
const { initializeAccountDatabase } = require("../../scripts/account-database.ts");
const { readProgram, withCatalog } = require("../../src/server/catalog.ts");
const { listComparisons, readComparison, saveComparison } = require("../../src/server/account/comparisons.ts");
const { POST: register } = require("../../src/app/api/auth/register/route.ts");
const { POST: compare } = require("../../src/app/api/comparisons/route.ts");
const { GET: health } = require("../../src/app/api/health/route.ts");
const { GET: universities } = require("../../src/app/api/universities/route.ts");
const { GET: programs } = require("../../src/app/api/programs/route.ts");
const { GET: program } = require("../../src/app/api/programs/[id]/route.ts");
const { courseThrough } = require("../../src/lib/course-period.ts");
const schemas = require("../../src/contracts/schemas.ts");
const demo = require("../../data/demo-catalog.json");
const official = require("../../data/official-catalog.json");
const topicPeriods = require("../../data/official-course-topic-periods.json");
const baseline = require("../comparison-baselines/mai-090304-to-090301.json");

const archivedCatalogPath = process.argv[2];
assert.ok(archivedCatalogPath, "Pass the path to data/official-catalog.json extracted from the Nov 30 archive.");
const hash = (path) => createHash("sha256").update(readFileSync(path)).digest("hex");
assert.equal(hash(archivedCatalogPath), baseline.version.catalogSha256);
const archived = JSON.parse(readFileSync(archivedCatalogPath, "utf8"));
const inputs = [...demo, ...official];
const tables = {
  universities: "id", programs: "id", courses: "id", course_semester_loads: "course_id",
};

function snapshot() {
  const result = withCatalog((database) => {
    assert.deepEqual(database.pragma("foreign_key_check"), []);
    assert.equal(database.pragma("integrity_check", { simple: true }), "ok");
    return Object.fromEntries(Object.entries(tables).map(([table, key]) => {
      const rows = database.prepare(`SELECT * FROM ${table} ORDER BY ${key}`).all();
      assert.equal(new Set(rows.map((row) => row[key])).size, rows.length);
      return [table, rows];
    }));
  });
  assert.ok(!(result instanceof Response));
  return result;
}

function identities(snapshotData) {
  return {
    universities: snapshotData.universities.map(({ id }) => id),
    programs: snapshotData.programs.map(({ id, university_id }) => [id, university_id]),
    courses: snapshotData.courses.map(({ id, program_id }) => [id, program_id]),
    semesterLoads: snapshotData.course_semester_loads.map(({ course_id }) => course_id),
  };
}

function verifyCatalogContents() {
  const result = withCatalog((database) => {
    for (const { program: expectedProgram, courses: expectedCourses } of inputs) {
      const found = readProgram(database, expectedProgram.id);
      assert.ok(found);
      assert.deepEqual(found.program, expectedProgram);
      assert.deepEqual(new Map(found.courses.map((course) => [course.id, course])),
        new Map(expectedCourses.map((course) => [course.id, course])));
    }
  });
  assert.equal(result, undefined);
}

function verifyTopicPeriods() {
  const byId = new Map(inputs.flatMap(({ courses }) => courses.map((course) => [course.id, course])));
  return Object.entries(topicPeriods).map(([id, periods]) => {
    const expected = byId.get(id);
    assert.ok(expected?.semesterLoads);
    const stored = withCatalog((database) => readProgram(database, expected.programId).courses.find((course) => course.id === id));
    assert.deepEqual(stored, expected);
    assert.deepEqual(Object.keys(periods).map(Number), stored.semesterLoads.map(({ semester }) => semester));
    assert.deepEqual(new Set(Object.values(periods).flat()), new Set(stored.topics));
    const throughSemester = stored.semesterLoads.map(({ semester }, index) => {
      const projected = courseThrough(stored, semester, periods);
      const selectedLoads = stored.semesterLoads.slice(0, index + 1);
      const expectedTopics = [...new Set(selectedLoads.flatMap((load) => periods[load.semester]))];
      assert.deepEqual(new Set(projected.topics), new Set(expectedTopics));
      const hours = selectedLoads.reduce((total, load) => total + load.hours, 0);
      assert.ok(selectedLoads.every((load) => load.hours !== null));
      assert.equal(projected.hours, hours);
      return { semester, hours, topics: projected.topics };
    });
    return { id, wholeCourseTopics: stored.topics, throughSemester };
  });
}

const request = (path, data, headers = {}) => new Request(`http://localhost${path}`, data
  ? { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(data) }
  : undefined);

async function verifyApi() {
  const legacyInput = {
    sourceProgramId: "program-a", targetProgramId: "program-b", targetSemester: 1, mode: "local",
    completedCourses: [
      { kind: "catalog", courseId: "a-math" },
      { kind: "manual", id: "manual-1", name: "Введение в программирование", hours: null, topics: [] },
    ],
  };
  const id = baseline.request.targetProgramId;
  const checks = [
    ["GET /api/health", health(request("/api/health")), 200, schemas.healthResponseSchema],
    ["GET /api/universities", universities(request("/api/universities")), 200, schemas.universitiesResponseSchema],
    ["GET /api/programs?universityId=mai", programs(request("/api/programs?universityId=mai")), 200, schemas.programsResponseSchema],
    ["GET /api/programs/[id]", program(request(`/api/programs/${id}`), { params: Promise.resolve({ id }) }), 200, schemas.programDetailsResponseSchema],
    ["GET /api/programs (invalid query)", programs(request("/api/programs")), 400, schemas.errorResponseSchema],
    ["GET /api/programs/[id] (unknown program)", program(request("/api/programs/program-missing"), {
      params: Promise.resolve({ id: "program-missing" }),
    }), 404, schemas.errorResponseSchema],
    ["POST /api/comparisons (legacy request without sourceSemester)", compare(request("/api/comparisons", legacyInput)),
      200, schemas.comparisonResponseSchema],
    ["POST /api/comparisons (invalid semester)", compare(request("/api/comparisons", { ...legacyInput, targetSemester: 0 })),
      400, schemas.errorResponseSchema],
  ];
  const results = {};
  for (const [name, pending, status, schema] of checks) {
    const response = await pending;
    assert.equal(response.status, status);
    results[name] = { status, body: schema.parse(await response.json()) };
  }
  assert.ok(results["GET /api/universities"].body.items.some(({ id }) => id === "mai"));
  assert.ok(results["GET /api/programs?universityId=mai"].body.items.some((entry) => entry.id === id));
  assert.equal(results["GET /api/programs/[id]"].body.program.id, id);
  const legacy = results["POST /api/comparisons (legacy request without sourceSemester)"].body;
  assert.deepEqual(legacy.summary, { total: 3, possible_match: 1, review_required: 1, not_found: 1 });
  assert.deepEqual(legacy.rows.map(({ target, match, category }) => [target.id, match?.id ?? null, category]), [
    ["b-logic", null, "not_found"], ["b-math", "a-math", "possible_match"], ["b-programming", "manual-1", "review_required"],
  ]);
  return results;
}

const directory = mkdtempSync(join(tmpdir(), "vuzmost-final-"));
const catalogPath = join(directory, "catalog.sqlite");
const accountPath = join(directory, "accounts.sqlite");
const settings = {
  VUZMOST_DB_PATH: catalogPath, VUZMOST_ACCOUNT_DB_PATH: accountPath, VUZMOST_APP_ORIGIN: "http://localhost",
};
const previousSettings = Object.fromEntries(Object.keys(settings).map((key) => [key, process.env[key]]));
const counts = (rows) => Object.fromEntries(Object.entries(rows).map(([table, data]) => [table, data.length]));
let evidence;

try {
  Object.assign(process.env, settings);
  seedCatalog(catalogPath, demo, archived);
  const original = snapshot();
  initializeAccountDatabase(accountPath);
  const registration = await register(request("/api/auth/register", {
    email: "report-owner@example.com", name: "Контрольная запись", password: "Пароль для одноразовой проверки",
  }, { Origin: "http://localhost" }));
  assert.equal(registration.status, 201);
  const { user } = await registration.json();
  const savedId = saveComparison(user.id, baseline.request, baseline.result, {
    source: "МАИ 09.03.04", target: "МАИ 09.03.01", demo: false, partial: true,
  });
  const saved = readComparison(user.id, savedId);
  const accountHash = hash(accountPath);
  assert.deepEqual(saved.result, baseline.result);

  function importUpdatedCatalog() {
    const run = spawnSync(process.execPath, ["--import", "tsx", "scripts/setup.ts", "--official"], { encoding: "utf8" });
    assert.equal(run.status, 0, run.stderr || String(run.error));
    assert.equal(hash(accountPath), accountHash);
    assert.deepEqual(readComparison(user.id, savedId), saved);
    assert.equal(listComparisons(user.id)[0]?.id, savedId);
    verifyCatalogContents();
    return snapshot();
  }

  const first = importUpdatedCatalog();
  const firstPeriods = verifyTopicPeriods();
  const firstApi = await verifyApi();
  const second = importUpdatedCatalog();
  assert.deepEqual(identities(first), identities(original));
  assert.deepEqual(second, first);
  assert.deepEqual(verifyTopicPeriods(), firstPeriods);
  assert.deepEqual(await verifyApi(), firstApi);

  const originalCourses = new Map(original.courses.map((course) => [course.id, course]));
  const originalLoads = new Map(original.course_semester_loads.map((load) => [load.course_id, load.loads]));
  const changedCourseIds = first.courses.filter((course) => JSON.stringify(course) !== JSON.stringify(originalCourses.get(course.id))
    || first.course_semester_loads.find((load) => load.course_id === course.id)?.loads !== originalLoads.get(course.id))
    .map(({ id }) => id);
  evidence = {
    catalogHashes: { original: hash(archivedCatalogPath), updated: hash("data/official-catalog.json") },
    rowCounts: { original: counts(original), firstImport: counts(first), secondImport: counts(second) },
    duplicates: 0, foreignKeyViolations: 0, sqliteIntegrity: "ok",
    allIdsAndRelationsPreservedFromArchive: true,
    allCatalogFieldsMatchInput: true,
    allSqlRowsEqualAfterBothImports: true,
    changedCourseIds,
    verifiedTopicPeriods: firstPeriods,
    historicalReportFixture: {
      originalRequest: baseline.request,
      outcomeAfterBothImports: "available and unchanged",
      resultSummary: saved.result.summary,
      ownerHistoryContainsEntry: true,
      separateAccountsDatabaseSha256Unchanged: true,
    },
    legacyApi: Object.fromEntries(Object.entries(firstApi).map(([route, { status }]) => [route, status])),
  };
} finally {
  for (const [key, value] of Object.entries(previousSettings)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  for (const path of [catalogPath, accountPath]) {
    for (const suffix of ["", "-shm", "-wal", "-journal"]) rmSync(path + suffix, { force: true });
  }
  rmdirSync(directory);
}

console.log(JSON.stringify(evidence, null, 2));
