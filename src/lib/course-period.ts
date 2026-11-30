import type { Course } from "@/contracts/schemas";

export type CourseInPeriod = Course & { topicsCoverFullCourse?: true };
export type TopicsBySemester = Readonly<Partial<Record<number, readonly string[]>>>;
export const fullCourseTopicsWarning = "Темы указаны за весь курс. Для выбранных семестров нужна разбивка по темам.";

export function courseThrough(course: Course, semester: number, topicPeriods?: TopicsBySemester): CourseInPeriod | null {
  if (course.semester > semester) return null;
  if (!course.semesterLoads) return course;
  const loads = course.semesterLoads.filter((load) => load.semester <= semester);
  if (loads.length === course.semesterLoads.length) return course;

  let topicsInPeriod: Pick<CourseInPeriod, "topics" | "topicsCoverFullCourse"> = course.topics.length
    ? { topics: [], topicsCoverFullCourse: true }
    : { topics: [] };
  if (topicPeriods && course.semesterLoads.every((load) => topicPeriods[load.semester]?.length)) {
    const catalogTopics = new Set(course.topics);
    const documented = new Set(course.semesterLoads.flatMap((load) => topicPeriods[load.semester] ?? []));
    if (documented.size === catalogTopics.size && [...documented].every((topic) => catalogTopics.has(topic))) {
      topicsInPeriod = { topics: [...new Set(loads.flatMap((load) => topicPeriods[load.semester] ?? []))] };
    }
  }
  return {
    ...course,
    hours: loads.some((load) => load.hours === null) ? null : loads.reduce((sum, load) => sum + (load.hours ?? 0), 0),
    semesterLoads: loads,
    ...topicsInPeriod,
  };
}
