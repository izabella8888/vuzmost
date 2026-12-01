import Link from "next/link";
import { notFound } from "next/navigation";
import { programParamsSchema } from "@/contracts/schemas";
import { readProgram, withCatalog } from "@/server/catalog";
import styles from "../../interior.module.css";

export default async function ProgramPage({ params }: { params: Promise<{ id: string }> }) {
  const parsed = programParamsSchema.safeParse(await params);
  if (!parsed.success) notFound();
  const details = withCatalog((database) => readProgram(database, parsed.data.id));
  if (details instanceof Response) throw new Error("Каталог временно недоступен.");
  if (!details) notFound();
  const { program, courses } = details;
  const periods = Array.from({ length: program.maxSemester }, (_, index) => {
    const semester = index + 1;
    const entries = courses.flatMap((course) => {
      const loads = course.semesterLoads ?? [{ semester: course.semester, hours: course.hours }];
      const load = loads.find((item) => item.semester === semester);
      return load ? [{ course, hours: load.hours, showTotal: loads.length > 1 && load.hours === null }] : [];
    });
    return { semester, entries };
  });
  return <main id="main-content" className={styles.page}>
    <Link className="button-secondary" href="/compare">← К сравнению</Link>
    <h1>{program.name}</h1>
    <p>{program.code} · {program.curriculumYear} · {program.dataKind === "demo"
      ? "Демонстрационный план"
      : `Фрагмент официального плана: обязательные дисциплины, семестры 1–${program.maxSemester}`}</p>
    {program.sourceUrl && <a className="button-secondary" href={program.sourceUrl} target="_blank" rel="noopener">Оригинал учебного плана ↗</a>}
    <h2>Дисциплины</h2>
    {periods.map(({ semester, entries }) => <details key={semester} open={semester === 1} className={styles.semesterPlan}>
      <summary>{semester}-й семестр · {entries.length} предметов</summary>
      {entries.length === 0 ? <p>В каталоге нет дисциплин за этот семестр.</p> : <ul>{entries.map(({ course, hours, showTotal }) => <li key={course.id}>
        <strong>{course.name}</strong> · {hours !== null ? `${hours} акад. ч. за семестр`
          : showTotal && course.hours !== null ? `${course.hours} акад. ч. за весь предмет` : "Часы не указаны"}
        {course.topics.length > 0 && <details><summary>Темы</summary>{course.topics.join(" · ")}</details>}
      </li>)}</ul>}
    </details>)}
  </main>;
}
