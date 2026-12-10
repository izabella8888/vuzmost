import sourceStyles from "@/components/SourceRegistry.module.css";
import { readOfficialPrograms, readUniversities, withCatalog } from "@/server/catalog";
import { moscowUniversityIds } from "@/server/moscow-catalog";
import { readSourceRegistry } from "@/server/source-mcp";
import styles from "../interior.module.css";

export const metadata = { title: "Источники учебных планов — ВузМост" };
export const dynamic = "force-dynamic";

const moscowIds = new Set<string>(moscowUniversityIds);

const plural = new Intl.PluralRules("ru");

function planCount(count: number) {
  const form = plural.select(count);
  const noun = form === "one" ? "учебный план" : form === "few" ? "учебных плана" : "учебных планов";
  return `${count} ${noun}`;
}

export default async function SourcesPage() {
  const catalog = withCatalog((database) => ({
    universities: readUniversities(database).items.filter(({ id }) => moscowIds.has(id)),
    programs: readOfficialPrograms(database).items.filter(({ universityId, sourceUrl }) =>
      moscowIds.has(universityId) && sourceUrl && /^https?:\/\//i.test(sourceUrl)),
  }));
  const registry = catalog instanceof Response || catalog.programs.length === 0
    ? null
    : await readSourceRegistry(AbortSignal.timeout(10_000)).catch(() => null);
  const urlsByProgram = new Map(registry?.items.map(({ id, url }) => [id, url]));
  const mcpCount = catalog instanceof Response ? 0
    : catalog.programs.filter(({ id, sourceUrl }) => urlsByProgram.get(id) === sourceUrl).length;
  const groups = catalog instanceof Response ? [] : catalog.universities.map((university) => ({
    university,
    programs: catalog.programs.filter(({ universityId }) => universityId === university.id),
  })).filter(({ programs }) => programs.length > 0)
    .sort((a, b) => a.university.name.localeCompare(b.university.name, "ru"));

  return <main id="main-content" className={styles.page}>
    <section className={sourceStyles.section} aria-labelledby="source-title">
      <header className={styles.pageHeading}>
        <h1 id="source-title">Источники учебных планов</h1>
        <p>Документы и страницы московских вузов, на которых основан каталог ВузМоста. Раскройте вуз, чтобы увидеть его программы и ссылки.</p>
      </header>
      {catalog instanceof Response ? <p className={sourceStyles.error} role="alert">Каталог источников временно недоступен. Обновите страницу позже.</p>
        : groups.length === 0 ? <p className={sourceStyles.empty}>Официальные учебные планы московских вузов пока не загружены.</p>
          : <>
            <p className={sourceStyles.count}>Вузов: <strong>{groups.length}</strong> · Учебных планов: <strong>{catalog.programs.length}</strong></p>
            <p className={sourceStyles.count}>
              {mcpCount > 0
                ? `Из реестра через файловый MCP загружено ссылок: ${mcpCount} из ${catalog.programs.length}.`
                : registry
                  ? "Показаны ссылки из каталога. В реестре MCP нет совпадающих записей."
                  : "Ссылки загружены из каталога. Реестр MCP сейчас недоступен."}
            </p>
            <ul className={sourceStyles.list} aria-label="Вузы с учебными планами">
              {groups.map(({ university, programs }) => <li key={university.id}>
                <details className={sourceStyles.university}>
                  <summary>{university.name}<span>{planCount(programs.length)}</span></summary>
                  <ul className={sourceStyles.programs}>
                    {programs.map((program) => {
                      const registryUrl = urlsByProgram.get(program.id);
                      const sourceUrl = registryUrl === program.sourceUrl ? registryUrl : program.sourceUrl;
                      return <li key={program.id}>
                        <strong>{program.name}</strong>
                        <p>{program.code} · Набор {program.curriculumYear}</p>
                        <a className="button-secondary" href={sourceUrl ?? undefined} target="_blank" rel="noreferrer"
                          aria-label={`Источник плана: ${program.name}, набор ${program.curriculumYear}`}>Источник плана ↗</a>
                      </li>;
                    })}
                  </ul>
                </details>
              </li>)}
            </ul>
          </>}
    </section>
  </main>;
}
