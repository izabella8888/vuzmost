import { comparisonRequestSchema, type ComparisonResponse } from "@/contracts/schemas";
import { catalogError, catalogJson, readProgram, withCatalog } from "@/server/catalog";
import { compareCourses, type CompletedCourse } from "@/server/compare-courses";
import { compareTopicsByMeaning } from "@/server/semantic-comparison";
import { addReportContext } from "@/server/report-context";

export async function POST(request: Request) {
  if (new URL(request.url).searchParams.size > 0) return catalogError(400);

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return catalogError(400);
  }
  const parsed = comparisonRequestSchema.safeParse(payload);
  if (!parsed.success) return catalogError(400);

  const { sourceProgramId, targetProgramId, targetSemester, mode, completedCourses } = parsed.data;
  const inputs = withCatalog((database) => {
    const source = readProgram(database, sourceProgramId);
    const target = readProgram(database, targetProgramId);
    if (!source || !target) return catalogError(404);
    if (targetSemester > target.program.maxSemester) return catalogError(400);

    const sourceCourses = new Map(source.courses.map((course) => [course.id, course]));
    const completed: CompletedCourse[] = [];
    for (const course of completedCourses) {
      if (course.kind === "manual") {
        completed.push(course);
      } else {
        const selected = sourceCourses.get(course.courseId);
        if (!selected) return catalogError(400);
        completed.push({ ...selected, kind: "catalog" });
      }
    }

    return { targets: target.courses.filter((course) => course.semester <= targetSemester), completed };
  });
  if (inputs instanceof Response) return inputs;

  const { targets, completed } = inputs;
  const credentials = request.headers.get("X-Vuzmost-Assistant") === "1"
    ? process.env.GIGACHAT_CREDENTIALS?.trim()
    : undefined;
  const respond = (result: ComparisonResponse) => catalogJson(
    credentials ? addReportContext(result, targets, completed, credentials) : result,
  );
  if (mode === "local" || !targets.some((course) => course.topics.length) || !completed.some((course) => course.topics.length)) {
    return respond(compareCourses(targets, completed));
  }

  const semanticMatches = await compareTopicsByMeaning(targets, completed, request.signal);
  if (semanticMatches) return respond(compareCourses(targets, completed, semanticMatches));
  return respond({ ...compareCourses(targets, completed), mode: "local_fallback" });
}
