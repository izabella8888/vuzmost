import "server-only";
import { randomUUID } from "node:crypto";
import { comparisonResponseSchema, comparisonRequestSchema, type ComparisonRequest, type ComparisonResponse } from "@/contracts/schemas";
import { withAccountDatabase } from "./database";

type Labels = { source: string; target: string; demo: boolean; partial: boolean };
type Entry = { id: string; createdAt: number; source: string; target: string };
type Stored = Entry & { payload: string; report: string; demo: number; partial: number };

export function saveComparison(userId: string, payload: ComparisonRequest, report: ComparisonResponse, labels: Labels) {
  const id = randomUUID();
  const { rows, mode, summary } = report;
  withAccountDatabase((database) => database.prepare(`
    INSERT INTO comparisons (id, user_id, created_at, source_label, target_label, payload, report, demo, partial)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, userId, Date.now(), labels.source, labels.target, JSON.stringify(payload),
    JSON.stringify({ rows, mode, summary }), Number(labels.demo), Number(labels.partial)));
  return id;
}

const summarySchema = comparisonResponseSchema.shape.summary;

export function listComparisons(userId: string) {
  const entries = withAccountDatabase((database) => database.prepare(`
    SELECT id, created_at AS createdAt, source_label AS source, target_label AS target,
      CASE WHEN json_valid(report) THEN
        CASE WHEN json_type(report, '$.summary') = 'object' THEN json_extract(report, '$.summary') END
      END AS summary
    FROM comparisons WHERE user_id = ? ORDER BY created_at DESC, id LIMIT 50
  `).all(userId) as (Entry & { summary: string | null })[]);
  return entries.map(({ summary, ...entry }) => {
    const parsed = summarySchema.safeParse(summary && JSON.parse(summary));
    return { ...entry, summary: parsed.success ? parsed.data : null };
  });
}

export function readComparison(userId: string, id: string) {
  const entry = withAccountDatabase((database) => database.prepare(`
    SELECT id, created_at AS createdAt, source_label AS source, target_label AS target, payload, report, demo, partial
    FROM comparisons WHERE id = ? AND user_id = ?
  `).get(id, userId) as Stored | undefined);
  if (!entry) return null;
  const payload = comparisonRequestSchema.parse(JSON.parse(entry.payload));
  return {
    result: comparisonResponseSchema.parse(JSON.parse(entry.report)),
    sourceProgramId: payload.sourceProgramId,
    targetProgramId: payload.targetProgramId,
    context: { source: entry.source, target: entry.target, semester: payload.targetSemester,
      sourceSemester: payload.sourceSemester, requestedMode: payload.mode, completedCount: payload.completedCourses.length, demo: Boolean(entry.demo), partial: Boolean(entry.partial) },
  };
}
