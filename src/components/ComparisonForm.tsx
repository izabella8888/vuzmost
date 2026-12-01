"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import type { ComparisonRequest, ComparisonResponse, ProgramDetails } from "@/contracts/schemas";
import { courseThrough } from "@/lib/course-period";
import { catalogApi } from "@/lib/api-client";
import ComparisonResults from "./ComparisonResults";
import styles from "./ComparisonForm.module.css";

type ManualCourse = Extract<ComparisonRequest["completedCourses"][number], { kind: "manual" }>;
type ResultState = { signature: string } & (
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; data: ComparisonResponse }
);

type Step = "period" | "courses" | "mode";
const steps: { id: Step; label: string; title: string; hint: string }[] = [
  { id: "period", label: "Период", title: "За какой период сравниваем?", hint: "Например, укажите 2 слева и 3 справа, если закончили два семестра и хотите начать третий в новом вузе." },
  { id: "courses", label: "Дисциплины", title: "Что вы уже изучили?", hint: "Отметьте сданные предметы. ВузМост будет искать соответствия именно среди них." },
  { id: "mode", label: "Расчёт", title: "Как искать совпадения?", hint: "В отчёте будет предварительный список предметов к досдаче и вопросов для учебного отдела." },
];

function SemesterPicker({ name, title, hint, max, value, lastLabel, onChange }: {
  name: string; title: string; hint: string; max: number; value: number; lastLabel?: string; onChange: (value: number) => void;
}) {
  return <fieldset className={styles.periodCard} aria-describedby={`${name}-hint`}>
    <legend>{title}</legend>
    <p id={`${name}-hint`} className={styles.hint} aria-live="polite">{hint}</p>
    <div className={styles.semesterChoices}>{Array.from({ length: max }, (_, index) => {
      const semester = index + 1;
      return <label key={semester}>
        <input type="radio" name={name} value={semester} checked={semester === value} onChange={() => onChange(semester)} />
        <span>{semester === max && lastLabel ? lastLabel : semester}</span>
      </label>;
    })}</div>
  </fieldset>;
}

export default function ComparisonForm({ source, target, sourceUniversity, targetUniversity, active, onBack }: { source: ProgramDetails; target: ProgramDetails | null; sourceUniversity: string; targetUniversity: string; active: boolean; onBack: () => void }) {
  const [step, setStep] = useState<Step>("period");
  const [filter, setFilter] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [manual, setManual] = useState<ManualCourse[]>([]);
  const [name, setName] = useState("");
  const [hours, setHours] = useState("");
  const [topics, setTopics] = useState("");
  const [inputError, setInputError] = useState("");
  const [sourceSemester, setSourceSemester] = useState(1);
  const [semester, setSemester] = useState(1);
  const [mode, setMode] = useState<ComparisonRequest["mode"]>("local");
  const [result, setResult] = useState<ResultState | null>(null);
  const [cancelled, setCancelled] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const stepHeading = useRef<HTMLHeadingElement | null>(null);
  const resultsHeading = useRef<HTMLHeadingElement | null>(null);
  const hasDraft = Boolean(name.trim() || hours.trim() || topics.trim());
  const targetSemester = Math.min(semester, target?.program.maxSemester ?? 1);
  const visibleCourses = source.courses.flatMap((course) => courseThrough(course, sourceSemester) ?? []);
  const visibleIds = new Set(visibleCourses.map(({ id }) => id));
  const filteredCourses = visibleCourses.filter(({ name }) => name.toLowerCase().includes(filter.trim().toLowerCase()));
  const listedCourses = showAll ? filteredCourses : filteredCourses.slice(0, 12);
  const activeStep = steps.findIndex(({ id }) => id === step);
  const activeSelection = selected.filter((id) => visibleIds.has(id));
  const completedCount = activeSelection.length + manual.length;
  const payload: ComparisonRequest = {
    sourceProgramId: source.program.id, targetProgramId: target?.program.id ?? "",
    targetSemester, sourceSemester, mode,
    completedCourses: [...activeSelection.map((courseId) => ({ kind: "catalog" as const, courseId })), ...manual],
  };
  const signature = JSON.stringify(payload);
  // Любое изменение входных данных отменяет запрос; результат привязан к точному запросу.
  useEffect(() => () => controller.current?.abort(), [signature]);
  const current = result?.signature === signature ? result : null;
  useEffect(() => {
    if (current?.status === "ready") resultsHeading.current?.focus();
  }, [current]);
  useEffect(() => {
    if (active) stepHeading.current?.focus();
  }, [active, step]);

  function invalidate() {
    controller.current?.abort();
    setResult(null);
    setCancelled(false);
  }

  function goTo(next: Step) {
    if (step === next) return;
    invalidate();
    setStep(next);
  }

  function addManual(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = hours.trim() === "" ? null : Number(hours);
    if (!name.trim() || (value !== null && (!Number.isSafeInteger(value) || value <= 0))) {
      setInputError("Укажите название и положительное целое число часов или оставьте часы пустыми.");
      return;
    }
    invalidate();
    setManual((items) => [...items, { kind: "manual", id: `manual-${crypto.randomUUID()}`, name: name.trim(), hours: value, topics: topics.split("\n").map((topic) => topic.trim()).filter(Boolean) }]);
    setName(""); setHours(""); setTopics(""); setInputError("");
  }

  async function compare() {
    if (!target || targetSemester === 0 || hasDraft || (controller.current && !controller.current.signal.aborted)) return;
    setCancelled(false);
    const requestController = new AbortController();
    controller.current = requestController;
    setResult({ signature, status: "loading" });
    try {
      const data = await catalogApi.compare(payload, requestController.signal, true);
      if (!requestController.signal.aborted) setResult({ signature, status: "ready", data });
    } catch (error) {
      if (!requestController.signal.aborted) setResult({ signature, status: "error", message: error instanceof Error ? error.message : "Не удалось сравнить дисциплины." });
    } finally {
      if (controller.current === requestController) controller.current = null;
    }
  }

  if (current?.status === "ready" && target) {
    return <ComparisonResults result={current.data} headingRef={resultsHeading}
      onBack={() => { invalidate(); goTo("courses"); }}
      context={{ source: `${sourceUniversity} · ${source.program.name} (${source.program.curriculumYear})`,
        target: `${targetUniversity} · ${target.program.name} (${target.program.curriculumYear})`,
        sourceUrl: source.program.sourceUrl, targetUrl: target.program.sourceUrl,
        semester: targetSemester, sourceSemester, requestedMode: mode, completedCount: payload.completedCourses.length, demo: source.program.dataKind === "demo" || target.program.dataKind === "demo",
        partial: source.program.dataKind === "official" || target.program.dataKind === "official" }} />;
  }

  return <section className={`${styles.section} ${styles.wizard}`} aria-labelledby="completed-title">
    <nav aria-label="Шаги заполнения"><ol className={styles.wizardSteps}>
      {steps.map(({ id, label }, index) => <li key={id}><button type="button"
        aria-current={step === id ? "step" : undefined} disabled={index > activeStep}
        onClick={() => goTo(id)}><span aria-hidden="true">{index < activeStep ? "✓" : index + 1}</span>{label}</button></li>)}
    </ol></nav>
    <div key={step} className={styles.wizardPanel}>
    <div className={styles.wizardIntro}>
      <h2 id="completed-title" ref={stepHeading} tabIndex={-1}>{steps[activeStep].title}</h2>
      <p>{steps[activeStep].hint}</p>
    </div>
    {step === "period" && <div className={styles.periodGrid}>
      <SemesterPicker name="source-period" title="Сколько семестров вы уже закончили?" hint="Укажите число завершённых семестров в текущем вузе. Затем отметьте пройденные предметы."
        max={source.program.maxSemester} value={sourceSemester} onChange={(value) => {
          invalidate();
          setSourceSemester(value);
          setFilter("");
          setShowAll(false);
        }} />
      {target && <SemesterPicker name="target-period" title="С какого семестра вы хотите начать в новом вузе?"
        hint={targetSemester === target.program.maxSemester ? `В сравнение войдёт весь план принимающей программы · ${targetSemester} семестров.`
          : targetSemester === 0 ? "Перед первым семестром в новой программе ещё нет предметов для сравнения."
          : targetSemester === 1 ? "Проверим предметы за первый семестр новой программы."
            : `Проверим предметы новой программы за семестры 1–${targetSemester}.`}
        max={target.program.maxSemester + 1} value={targetSemester + 1} lastLabel="Весь план"
        onChange={(value) => { invalidate(); setSemester(value - 1); }} />}
    </div>}
    {step === "courses" && <>
    <fieldset className={styles.fieldset}>
      <legend>Предметы за выбранный период</legend>
      <p className={styles.courseSelection} role="status">До {sourceSemester}-го семестра включительно · отмечено {activeSelection.length} из {visibleCourses.length}{manual.length > 0 && ` · вручную добавлено ${manual.length}`}</p>
      <div className={styles.courseTools}>
        {visibleCourses.length > 12 &&
          <label>Найти предмет<input type="search" value={filter} onChange={(event) => {
            setFilter(event.target.value);
            setShowAll(false);
          }} placeholder="Например, математика" /></label>}
        <button type="button" className={styles.secondary} disabled={!visibleCourses.length} onClick={() => {
          invalidate();
          setSelected((items) => [...new Set([...items, ...visibleIds])]);
        }}>Отметить все за этот период</button>
      </div>
      <div className={styles.courses}>{listedCourses.map((course) => <label key={course.id} className={styles.course}>
        <input type="checkbox" checked={selected.includes(course.id)} onChange={(event) => {
          invalidate();
          setSelected((items) => event.target.checked ? [...items, course.id] : items.filter((id) => id !== course.id));
        }} />
        <span><strong>{course.name}</strong><small>Семестр {course.semester} · {course.hours === null ? "Часы не указаны" : `${course.hours} акад. ч.`}</small></span>
      </label>)}</div>
      {!visibleCourses.length && <p>В плане нет предметов за этот период. Можно добавить их вручную.</p>}
      {visibleCourses.length > 0 && !listedCourses.length && <p>По этому запросу предметов нет.</p>}
      {filteredCourses.length > 12 && <button type="button" className={`${styles.secondary} ${styles.moreCourses}`}
        onClick={() => setShowAll((value) => !value)}>{showAll ? "Показать меньше" : `Показать все найденные · ${filteredCourses.length}`}</button>}
    </fieldset>
    <details className={styles.manualDrawer} open={manualOpen} onToggle={(event) => setManualOpen(event.currentTarget.open)}><summary>Добавить предмет вручную</summary>
    <form onSubmit={addManual} className={styles.manual}>

      <div className={styles.fields}>
        <label>Название дисциплины<input required aria-describedby={hasDraft ? "manual-guidance manual-draft" : "manual-guidance"} value={name} onChange={(event) => setName(event.target.value)} placeholder="Например, введение в программирование" /></label>
        <label>Академические часы<input type="number" min="1" step="1" value={hours} onChange={(event) => setHours(event.target.value)} placeholder="Если известны" /></label>
      </div>
      <label>Темы — каждая с новой строки<textarea rows={3} value={topics} onChange={(event) => setTopics(event.target.value)} placeholder={"Переменные\nУсловные операторы\nЦиклы"} /></label>
      <p id="manual-guidance" className={styles.hint}>Обязательно только название. Часы и темы можно оставить пустыми.</p>
      {hasDraft && manualOpen && <p id="manual-draft" role="status" className={styles.draft}>Предмет в ручном вводе ещё не добавлен. Добавьте его или очистите поля, чтобы продолжить.</p>}
      {inputError && <p role="alert" className={styles.error}>{inputError}</p>}
      <button type="submit" className={styles.secondary}>Добавить дисциплину</button>
      {hasDraft && <button type="button" className={styles.secondary} onClick={() => { setName(""); setHours(""); setTopics(""); setInputError(""); }}>Очистить ручной ввод</button>}

    </form></details>
    {manual.length > 0 && <ul className={styles.manualList} aria-label="Добавленные вручную предметы">{manual.map((course) => <li key={course.id}>
      <div><strong>{course.name}</strong><small>{course.hours === null ? "Часы не указаны" : `${course.hours} акад. ч.`}</small><p>{course.topics.length ? course.topics.join(" · ") : "Темы не указаны"}</p></div>
      <button type="button" className={styles.secondary} aria-label={`Удалить ${course.name}`} onClick={() => { invalidate(); setManual((items) => items.filter((item) => item.id !== course.id)); }}>Удалить</button>
    </li>)}</ul>}
    {hasDraft && !manualOpen && <p id="manual-draft" role="status" className={styles.draft}>Предмет в ручном вводе ещё не добавлен. Откройте ручной ввод, чтобы добавить его или очистить поля.</p>}
    </>}
    {step === "mode" && <>
      <fieldset className={styles.modePicker}>
        <legend className={styles.visuallyHidden}>Режим сравнения</legend>
        <label className={styles.modeCard}><input type="radio" name="comparison-mode" checked={mode === "local"}
          onChange={() => { invalidate(); setMode("local"); }} />
          <span><strong>Локально</strong><small>Сравнит названия, формулировки тем и часы. Подходит для первой оценки.</small></span>
        </label>
        <label className={styles.modeCard}><input type="radio" name="comparison-mode" checked={mode === "hybrid"}
          onChange={() => { invalidate(); setMode("hybrid"); }} />
          <span><strong>С ИИ</strong><small>GigaChat ищет темы, похожие по смыслу. Часы и пары проверяет ВузМост.</small></span>
        </label>
      </fieldset>
      {mode === "hybrid" && <p className={styles.hint}>Названия и темы, в том числе введённые вручную, отправляются в GigaChat. Если тем нет или ИИ недоступен, покажем локальный расчёт.</p>}
      <dl className={styles.wizardSummary} aria-label="Сводка перед расчётом">
        <div><dt>Где вы учитесь</dt><dd>{source.program.code} · {source.program.name}</dd>
          <dd className={styles.summaryMeta}>{sourceUniversity} · по {sourceSemester}-й семестр</dd></div>
        {target && <div><dt>Куда хотите перевестись</dt><dd>{target.program.code} · {target.program.name}</dd>
          <dd className={styles.summaryMeta}>{targetUniversity} · по {targetSemester}-й семестр</dd></div>}
        <div className={styles.summaryCount}><dt>Предметов для сравнения</dt><dd>{completedCount}</dd></div>
      </dl>
      {completedCount === 0 && <p className={styles.hint}>Предметы не отмечены. Все дисциплины принимающего плана будут показаны без найденного соответствия.</p>}
    </>}
    </div>
    <div className={styles.wizardFooter}>
      <button type="button" className={styles.secondary} onClick={() => {
        if (step === "period") { invalidate(); onBack(); }
        else goTo(step === "courses" ? "period" : "courses");
      }}>{step === "period" ? "← К выбору программ" : "← Назад"}</button>
      {step === "courses" && <span className={styles.wizardCount}>Для сравнения: {completedCount}</span>}
      {step === "period" && <button type="button" className={styles.primary} disabled={!target || targetSemester === 0}
        onClick={() => goTo("courses")}>К дисциплинам →</button>}
      {step === "courses" && <button type="button" className={styles.primary} disabled={hasDraft}
        onClick={() => goTo("mode")}>К расчёту →</button>}
      {step === "mode" && <button type="button" className={styles.primary} disabled={!target || targetSemester === 0 || hasDraft || current?.status === "loading"}
        onClick={compare}>{current?.status === "loading" ? "Сравниваем…" : "Сравнить дисциплины"}</button>}
      {current?.status === "loading" && <button type="button" className={styles.secondary} onClick={() => { invalidate(); setCancelled(true); }}>Отменить сравнение</button>}
    </div>
    {cancelled && <p role="status">Сравнение отменено. Предметы сохранены, можно запустить его снова.</p>}
    {current?.status === "loading" && <p role="status">Сопоставляем названия, темы и часы…</p>}
    {current?.status === "error" && <div role="alert" className={styles.error}><strong>Сравнение не выполнено</strong><p>{current.message}</p><p>Проверьте выбор и повторите сравнение. Введённые предметы сохранены.</p></div>}
  </section>;
}
