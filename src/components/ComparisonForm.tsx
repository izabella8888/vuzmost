"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import type { ComparisonRequest, ComparisonResponse, ProgramDetails } from "@/contracts/schemas";
import { catalogApi } from "@/lib/api-client";
import ComparisonResults from "./ComparisonResults";
import styles from "./ComparisonForm.module.css";

type ManualCourse = Extract<ComparisonRequest["completedCourses"][number], { kind: "manual" }>;
type ResultState = { signature: string } & (
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; data: ComparisonResponse }
);

export default function ComparisonForm({ source, target, sourceUniversity, targetUniversity }: { source: ProgramDetails; target: ProgramDetails | null; sourceUniversity: string; targetUniversity: string }) {
  const [selected, setSelected] = useState<string[]>([]);
  const [manual, setManual] = useState<ManualCourse[]>([]);
  const [name, setName] = useState("");
  const [hours, setHours] = useState("");
  const [topics, setTopics] = useState("");
  const [inputError, setInputError] = useState("");
  const [semester, setSemester] = useState(1);
  const [mode, setMode] = useState<ComparisonRequest["mode"]>("local");
  const [result, setResult] = useState<ResultState | null>(null);
  const [cancelled, setCancelled] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const resultsHeading = useRef<HTMLHeadingElement | null>(null);
  const hasDraft = Boolean(name.trim() || hours.trim() || topics.trim());
  const targetSemester = Math.min(semester, target?.program.maxSemester ?? 1);
  const payload: ComparisonRequest = {
    sourceProgramId: source.program.id, targetProgramId: target?.program.id ?? "",
    targetSemester, mode,
    completedCourses: [...selected.map((courseId) => ({ kind: "catalog" as const, courseId })), ...manual],
  };
  const signature = JSON.stringify(payload);
  // Любое изменение входных данных отменяет запрос; результат привязан к точному запросу.
  useEffect(() => () => controller.current?.abort(), [signature]);
  const current = result?.signature === signature ? result : null;
  useEffect(() => {
    if (current?.status === "ready") resultsHeading.current?.focus();
  }, [current]);

  function invalidate() {
    controller.current?.abort();
    setResult(null);
    setCancelled(false);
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
    if (!target || hasDraft) return;
    setCancelled(false);
    controller.current?.abort();
    const requestController = new AbortController();
    controller.current = requestController;
    requestController.signal.addEventListener("abort", () => {
      setResult((previous) => previous?.signature === signature ? null : previous);
    }, { once: true });
    setResult({ signature, status: "loading" });
    try {
      const data = await catalogApi.compare(payload, requestController.signal, true);
      if (!requestController.signal.aborted) setResult({ signature, status: "ready", data });
    } catch (error) {
      if (!requestController.signal.aborted) setResult({ signature, status: "error", message: error instanceof Error ? error.message : "Не удалось сравнить дисциплины." });
    }
  }

  return <section className={styles.section} aria-labelledby="completed-title">
    <span className={styles.step}>03 · Пройденные дисциплины</span>
    <h2 id="completed-title">Что вы уже изучили?</h2>
    <p className={styles.hint}>Отметьте только завершённые предметы. Если предмета нет в плане, добавьте его вручную. При смене текущей программы список очищается.</p>
    <fieldset className={styles.fieldset}>
      <legend>Предметы из текущей программы</legend>
      <div className={styles.courses}>{source.courses.map((course) => <label key={course.id} className={styles.course}>
        <input type="checkbox" checked={selected.includes(course.id)} onChange={(event) => {
          invalidate();
          setSelected((items) => event.target.checked ? [...items, course.id] : items.filter((id) => id !== course.id));
        }} />
        <span><strong>{course.name}</strong><small>Семестр {course.semester} · {course.hours === null ? "Часы не указаны" : `${course.hours} акад. ч.`}</small></span>
      </label>)}</div>
      {source.courses.length === 0 && <p>В плане нет предметов. Используйте ручной ввод.</p>}
    </fieldset>
    <form onSubmit={addManual} className={styles.manual}>
      <h3>Добавить свой предмет</h3>
      <div className={styles.fields}>
        <label>Название дисциплины<input required value={name} onChange={(event) => setName(event.target.value)} placeholder="Например, введение в программирование" /></label>
        <label>Академические часы<input type="number" min="1" step="1" value={hours} onChange={(event) => setHours(event.target.value)} placeholder="Если известны" /></label>
      </div>
      <label>Темы — каждая с новой строки<textarea rows={3} value={topics} onChange={(event) => setTopics(event.target.value)} placeholder={"Переменные\nУсловные операторы\nЦиклы"} /></label>
      <p className={styles.hint}>Часы и темы можно не указывать: сервис отметит, что сведения требуют уточнения. Для локального сравнения используйте формулировки тем из плана принимающего вуза, если они действительно изучены.</p>
      {inputError && <p role="alert" className={styles.error}>{inputError}</p>}
      <button type="submit" className={styles.secondary}>Добавить дисциплину</button>
      {hasDraft && <button type="button" className={styles.secondary} onClick={() => { setName(""); setHours(""); setTopics(""); setInputError(""); }}>Очистить ручной ввод</button>}
      <p className={styles.hint}>Перед сравнением нажмите «Добавить дисциплину», чтобы включить заполненный предмет в список.</p>
    </form>
    {manual.length > 0 && <ul className={styles.manualList} aria-label="Добавленные вручную предметы">{manual.map((course) => <li key={course.id}>
      <div><strong>{course.name}</strong><small>{course.hours === null ? "Часы не указаны" : `${course.hours} акад. ч.`}</small><p>{course.topics.length ? course.topics.join(" · ") : "Темы не указаны"}</p></div>
      <button type="button" className={styles.secondary} aria-label={`Удалить ${course.name}`} onClick={() => { invalidate(); setManual((items) => items.filter((item) => item.id !== course.id)); }}>Удалить</button>
    </li>)}</ul>}
    <div className={styles.actions}>
      <label>Сравнить план по семестр включительно<select value={targetSemester} disabled={!target} onChange={(event) => { invalidate(); setSemester(Number(event.target.value)); }}>
        {Array.from({ length: target?.program.maxSemester ?? 1 }, (_, index) => <option key={index + 1} value={index + 1}>{index + 1}</option>)}
      </select></label>
      <label>Режим сравнения<select value={mode} onChange={(event) => {
        invalidate();
        setMode(event.target.value === "hybrid" ? "hybrid" : "local");
      }}>
        <option value="local">Локально</option>
        <option value="hybrid">С ИИ</option>
      </select></label>
      {mode === "hybrid" && <p className={styles.hint}>Названия и темы, в том числе введённые вручную, отправляются в GigaChat. Указывайте только сведения о дисциплинах.</p>}
      <p>Пройденных предметов: <strong>{selected.length + manual.length}</strong></p>
      {!target && <p className={styles.hint}>Выберите принимающую программу, чтобы начать сравнение.</p>}
      {selected.length + manual.length === 0 && <p className={styles.hint}>Пока ничего не отмечено: все целевые дисциплины будут показаны без найденного соответствия.</p>}
      {hasDraft && <p role="status" className={styles.draft}>Предмет в ручном вводе ещё не добавлен. Нажмите «Добавить дисциплину» или «Очистить ручной ввод», затем запустите сравнение.</p>}
      <button type="button" className={styles.primary} disabled={!target || hasDraft || current?.status === "loading"} onClick={compare}>{current?.status === "loading" ? "Сравниваем…" : "Сравнить дисциплины"}</button>
      {current?.status === "loading" && <button type="button" className={styles.secondary} onClick={() => { invalidate(); setCancelled(true); }}>Отменить сравнение</button>}
    </div>
    {cancelled && <p role="status">Сравнение отменено. Предметы сохранены, можно запустить его снова.</p>}
    {current?.status === "loading" && <p role="status">Сопоставляем названия, темы и часы…</p>}
    {current?.status === "error" && <div role="alert" className={styles.error}><strong>Сравнение не выполнено</strong><p>{current.message}</p><p>Проверьте выбор и повторите сравнение. Введённые предметы сохранены.</p></div>}
    {current?.status === "ready" && target && <ComparisonResults result={current.data} headingRef={resultsHeading} context={{ source: `${sourceUniversity} · ${source.program.name} (${source.program.curriculumYear})`, target: `${targetUniversity} · ${target.program.name} (${target.program.curriculumYear})`, semester: targetSemester, demo: source.program.dataKind === "demo" || target.program.dataKind === "demo" }} />}
  </section>;
}
