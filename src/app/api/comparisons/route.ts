import { comparisonRequestSchema } from "@/contracts/schemas";
import { catalogError, catalogJson, readProgram, withCatalog } from "@/server/catalog";
import { compareCourses, type CompletedCourse } from "@/server/compare-courses";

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

  const { sourceProgramId, targetProgramId, targetSemester, completedCourses } = parsed.data;
  return withCatalog((database) => {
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

    return catalogJson(compareCourses(target.courses.filter((course) => course.semester <= targetSemester), completed));
  });
}
