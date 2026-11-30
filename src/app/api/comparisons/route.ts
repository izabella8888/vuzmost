import { comparisonRequestSchema, type ComparisonResponse } from "@/contracts/schemas";
import { catalogError, catalogJson, readProgram, readUniversities, withCatalog } from "@/server/catalog";
import { compareCourses, type CompletedCourse } from "@/server/compare-courses";
import { compareTopicsByMeaning } from "@/server/semantic-comparison";
import { courseThrough, type TopicsBySemester } from "@/lib/course-period";
import { requestToken, userFromToken } from "@/server/account/sessions";
import { saveComparison } from "@/server/account/comparisons";
import { addReportContext } from "@/server/report-context";
import officialTopicPeriods from "../../../../data/official-course-topic-periods.json";

const verifiedTopics: Readonly<Partial<Record<string, TopicsBySemester>>> = officialTopicPeriods;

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

  const { sourceProgramId, targetProgramId, targetSemester, sourceSemester, mode, completedCourses } = parsed.data;
  const inputs = withCatalog((database) => {
    const source = readProgram(database, sourceProgramId);
    const target = readProgram(database, targetProgramId);
    if (!source || !target) return catalogError(404);
    if (targetSemester > target.program.maxSemester || (sourceSemester ?? 1) > source.program.maxSemester) return catalogError(400);

    const sourceCourses = new Map(source.courses.map((course) => [course.id, course]));
    const completed: CompletedCourse[] = [];
    for (const course of completedCourses) {
      if (course.kind === "manual") {
        completed.push(course);
      } else {
        const courseDetails = sourceCourses.get(course.courseId);
        const selected = courseDetails
          && courseThrough(courseDetails, sourceSemester ?? source.program.maxSemester, verifiedTopics[courseDetails.id]);
        if (!selected) return catalogError(400);
        completed.push({ ...selected, kind: "catalog" });
      }
    }

    const universities = new Map(readUniversities(database).items.map(({ id, name }) => [id, name]));
    const label = ({ program }: typeof source) => [universities.get(program.universityId), `${program.name} (${program.curriculumYear})`].filter(Boolean).join(" · ");
    const labels = { source: label(source), target: label(target),
      demo: [source, target].some(({ program }) => program.dataKind === "demo"),
      partial: [source, target].some(({ program }) => program.dataKind === "official") };
    const targets = target.courses.flatMap((course) => courseThrough(course, targetSemester, verifiedTopics[course.id]) ?? []);
    return { labels, targets, completed };
  });
  if (inputs instanceof Response) return inputs;

  const { targets, completed } = inputs;
  const credentials = request.headers.get("X-Vuzmost-Assistant") === "1"
    ? process.env.GIGACHAT_CREDENTIALS?.trim()
    : undefined;
  const respond = (result: ComparisonResponse) => {
    let report = credentials ? addReportContext(result, targets, completed, credentials) : result;
    const token = requestToken(request);
    if (token) {
      try {
        const user = userFromToken(token);
        report = user
          ? { ...report, savedId: saveComparison(user.id, parsed.data, result, inputs.labels) }
          : { ...report, saveFailed: true };
      } catch {
        report = { ...report, saveFailed: true };
      }
    }
    return catalogJson(report);
  };
  if (mode === "local" || !targets.some((course) => course.topics.length) || !completed.some((course) => course.topics.length)) {
    return respond(compareCourses(targets, completed));
  }

  const semanticMatches = await compareTopicsByMeaning(targets, completed, request.signal);
  if (semanticMatches) return respond(compareCourses(targets, completed, semanticMatches));
  return respond({ ...compareCourses(targets, completed), mode: "local_fallback" });
}
