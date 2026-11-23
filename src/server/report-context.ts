import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { assistantContextMaxLength, type ComparisonResponse, type Course } from "@/contracts/schemas";
import type { CompletedCourse } from "./compare-courses";

export type ReportRow = ComparisonResponse["rows"][number] & {
  targetTopics: string[];
  completedTopics: string[];
};

const validityMs = 30 * 60 * 1_000;

function sign(payload: string, credentials: string) {
  return createHmac("sha256", credentials).update("vuzmost-report-assistant-v1\0").update(payload).digest();
}

export function addReportContext(
  result: ComparisonResponse,
  targets: Course[],
  completed: CompletedCourse[],
  credentials: string,
): ComparisonResponse {
  if (!result.rows.length) return result;

  const targetsById = new Map(targets.map((course) => [course.id, course]));
  const completedById = new Map(completed.map((course) => [`${course.kind}:${course.id}`, course]));
  const rows: ReportRow[] = result.rows.map((row) => ({
    ...row,
    targetTopics: targetsById.get(row.target.id)?.topics ?? [],
    completedTopics: row.match ? completedById.get(`${row.match.kind}:${row.match.id}`)?.topics ?? [] : [],
  }));
  const payload = Buffer.from(JSON.stringify({ expires: Date.now() + validityMs, rows })).toString("base64url");
  const context = `${payload}.${sign(payload, credentials).toString("base64url")}`;
  return context.length <= assistantContextMaxLength ? { ...result, assistantContext: context } : result;
}

export function readReportContext(context: string, credentials: string): ReportRow[] | null {
  const parts = context.split(".");
  if (parts.length !== 2 || !parts.every((part) => /^[\w-]+$/.test(part))) return null;

  const [payload, signature] = parts;
  const actual = Buffer.from(signature, "base64url");
  const expected = sign(payload, credentials);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;

  try {
    const { expires, rows } = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      expires: number;
      rows: ReportRow[];
    };
    return expires > Date.now() && Array.isArray(rows) ? rows : null;
  } catch {
    return null;
  }
}
