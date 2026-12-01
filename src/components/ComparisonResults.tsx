"use client";

import Link from "next/link";
import type { ComparisonResponse } from "@/contracts/schemas";
import { fullCourseTopicsWarning } from "@/lib/course-period";
import { useId, useState, type Ref } from "react";
import styles from "./ComparisonForm.module.css";
import ReportAssistant from "./ReportAssistant";
import TransferOverview from "./TransferOverview";
import TransferQuestions from "./TransferQuestions";

const categories = [
  ["not_found", "Без пары"],
  ["review_required", "Нужно уточнить"],
  ["possible_match", "Возможное совпадение"],
] as const;
const hours = (value: number | null) => value === null ? "—" : String(value);
const signed = (value: number) => value > 0 ? `+${value}` : String(value);

type Row = ComparisonResponse["rows"][number];
const previewLimit = 3;

function reviewAction({ target, match, warnings }: Row) {
  if (!match) return "Подходящий пройденный предмет уже учтён в другой строке. Уточните, какую дисциплину им можно закрыть.";
  if (target.hours === null || match.hours === null) {
    const side = match.hours === target.hours ? "обеих дисциплинах"
      : match.hours === null ? "пройденной дисциплине" : "принимающей дисциплине";
    return `Нет данных о часах в ${side}. Сверьте учебный план или справку.`;
  }
  const deficit = target.hours - match.hours;
  if (deficit > 0) {
    return `Можно ли закрыть разницу в ${deficit} акад. ч.? Если да, то как?`;
  }
  if (warnings.includes(fullCourseTopicsWarning)) {
    return "Какие темы нужно подтвердить за выбранные семестры?";
  }
  const missingTopics = warnings.find((text) => text.endsWith("темы не указаны."));
  if (missingTopics) {
    return `${missingTopics} Можно ли зачесть предмет после сверки рабочих программ?`;
  }
  const topicGap = warnings.find((text) => text.startsWith("Темы, покрытие которых не подтверждено"));
  if (topicGap) return `${topicGap} Можно ли подтвердить их по рабочей программе?`;
  if (warnings.includes("Среди указанных тем совпадений не найдено.")) {
    return "Система не нашла одинаковых тем. Совпадает ли содержание по рабочим программам?";
  }
  return "Подходит ли содержание пройденного предмета для перезачёта?";
}

function ReportRoute({ source, target, sourceUrl, targetUrl, sourceSemester, semester }: Props["context"]) {
  const plans = [
    { label: "Откуда", name: source, end: sourceSemester, url: sourceUrl },
    { label: "Куда", name: target, end: semester, url: targetUrl },
  ];
  return <dl className={styles.reportRoute} aria-label="Программы и периоды сравнения">
    {plans.map(({ label, name, end, url }) => <div key={label}>
      <dt>{label}<span>{end === undefined ? "Период не указан" : end === 1 ? "1-й семестр" : `семестры 1–${end}`}</span></dt>
      <dd>{name}
        {url && /^https?:\/\//i.test(url) && <a className={`button-secondary ${styles.planLink}`} href={url} target="_blank" rel="noreferrer"
          aria-label={`Учебный план: ${name}`}>Учебный план ↗</a>}
      </dd>
    </div>)}
  </dl>;
}

function ActionList({ rows, extraLabel }: { rows: Row[]; extraLabel: string }) {
  function list(items: Row[]) {
    return <ul className={styles.actionList}>{items.map((row) => {
      const completedHours = row.match?.hours ?? null;
      return <li key={row.target.id}>
        <strong>{row.target.name}</strong>
        {row.category !== "not_found" ? <>
          {row.match && row.match.name !== row.target.name && <small>Пройдено · {row.match.name}</small>}
          {completedHours !== null && row.target.hours !== null && <p className={styles.workload}>
            <span><small>Пройдено</small><strong>{completedHours} акад. ч.</strong></span>
            <span aria-hidden="true">→</span>
            <span><small>В новом вузе</small><strong>{row.target.hours} акад. ч.</strong></span>
          </p>}
          {row.category === "review_required" && <p>{reviewAction(row)}</p>}
        </> : <span>{row.target.semester}-й семестр</span>}
      </li>;
    })}</ul>;
  }
  return <>
    {list(rows.slice(0, previewLimit))}
    {rows.length > previewLimit && <details className={styles.actionMore}>
      <summary>{extraLabel} · ещё {rows.length - previewLimit}</summary>
      {list(rows.slice(previewLimit))}
    </details>}
  </>;
}

type Props = {
  result: ComparisonResponse;
  headingRef?: Ref<HTMLHeadingElement>;
  onBack?: () => void;
  context: { source: string; target: string; sourceUrl?: string | null; targetUrl?: string | null; semester: number; sourceSemester?: number; requestedMode?: "local" | "hybrid"; completedCount?: number; demo: boolean; partial: boolean };
};

export default function ComparisonResults({ result, headingRef, context, onBack }: Props) {
  const [tableExpanded, setTableExpanded] = useState(false);
  const tablePanelId = useId();

  const missing = result.rows.filter((row) => row.category === "not_found").sort((a, b) => a.target.semester - b.target.semester);
  const review = result.rows.filter((row) => row.category === "review_required");
  const candidates = result.rows.filter((row) => row.category === "possible_match");
  const noCompleted = context.completedCount === 0;
  return <section className={`${styles.section} ${styles.report}`} aria-labelledby="results-title">
    <div className={styles.reportActions}>
      {onBack ? <button type="button" className={styles.secondary} onClick={onBack}>← К дисциплинам</button> : <Link className="button-secondary" href="/account/comparisons">← Мои сравнения</Link>}
      <button type="button" className={styles.primary} onClick={() => window.print()}>Сохранить в PDF</button>
    </div>
    <h2 id="results-title" tabIndex={-1} ref={headingRef}>Результаты сравнения</h2>
    <ReportRoute {...context} />
    <TransferOverview summary={result.summary} pairedCount={result.rows.filter(({ match }) => match !== null).length} noCompleted={noCompleted} />
    {context.demo && <p className={styles.draft}>Демонстрационный расчёт. В сравнении есть вымышленный план.</p>}
    {noCompleted && result.rows.length > 0 && <p className={styles.draft}>Вы не отметили пройденные предметы. Сейчас у всех дисциплин принимающего плана статус «Без пары». Отметьте изученные предметы, чтобы оценить вероятные досдачи.</p>}
    {!result.rows.length && <p className={styles.hint}>В каталоге нет дисциплин принимающей программы за выбранный период.</p>}
    <div className={styles.reportNext}>
      {candidates.length > 0 && <section className={styles.matchBlock} aria-labelledby="match-title">
        <h3 id="match-title">Кандидаты на перезачёт <span>{candidates.length}</span></h3>
        <ActionList rows={candidates} extraLabel="Показать остальных кандидатов" />
      </section>}
      {review.length > 0 && <section aria-labelledby="review-title">
        <h3 id="review-title">Что уточнить по найденным дисциплинам <span>{review.length}</span></h3>
        <ActionList rows={review} extraLabel="Показать остальные уточнения" />
      </section>}
      {!noCompleted && missing.length > 0 && <section className={styles.debtBlock} aria-labelledby="debt-title">
        <h3 id="debt-title">Что, скорее всего, придётся досдать <span>{missing.length}</span></h3>
        <ActionList rows={missing} extraLabel="Показать остальные дисциплины без пары" />
      </section>}
    </div>
    {result.rows.length > 0 && <p className={styles.hint}>Решение о перезачёте и досдаче принимает вуз.</p>}
    {result.savedId && <p className={styles.reportActions}><Link className="button-secondary" href={`/account/comparisons/${result.savedId}`}>Отчёт сохранён в «Моих сравнениях»</Link></p>}
    {result.saveFailed && <p role="alert">Не удалось сохранить отчёт в кабинете. Его можно сохранить в PDF.</p>}
    {context.partial && <p className={styles.hint}>В расчёт вошли только загруженные обязательные дисциплины.</p>}
    {context.requestedMode === "hybrid" && result.mode === "local" &&
      <p className={styles.hint}>ИИ не использовался: для сопоставления нужны темы и у пройденных, и у принимающих дисциплин. Показано локальное сравнение.</p>}
    {result.mode === "hybrid" && <p className={styles.hint}>Темы сопоставлялись по смыслу с помощью ИИ. Часы проверил ВузМост.</p>}
    {result.mode === "local_fallback" && <p className={styles.hint}>Не удалось применить ИИ. Показано локальное сравнение.</p>}
    <div className={styles.fullReport}>
      <button type="button" className={styles.secondary} aria-expanded={tableExpanded} aria-controls={tablePanelId}
        onClick={() => setTableExpanded((expanded) => !expanded)}>Все соответствия и расчёт часов</button>
      <div id={tablePanelId} className={styles.tablePanel} data-expanded={tableExpanded}>
    <div className={styles.tableWrap} tabIndex={0} role="region" aria-label="Таблица соответствий, прокручивается по горизонтали">
      <table className={styles.table}>
        <caption>Дисциплины и разница в академических часах</caption>
        <thead><tr><th scope="col">Принимающий план</th><th scope="col">Пройденный предмет</th>
          <th scope="col">Часы: план / пройдено</th><th scope="col">Разница</th><th scope="col">Оценка</th></tr></thead>
        <tbody>{categories.flatMap(([key, label]) => result.rows.filter((row) => row.category === key).map((row) => {
          const delta = row.match && row.target.hours !== null && row.match.hours !== null
            ? signed(row.target.hours - row.match.hours) : "—";
          return <tr key={row.target.id}>
            <th scope="row">{row.target.name}<small>Семестр {row.target.semester}</small></th>
            <td>{row.match?.name ?? "—"}</td>
            <td>{hours(row.target.hours)} / {hours(row.match?.hours ?? null)}</td>
            <td>{delta}</td>
            <td><span className={`${styles.badge} ${styles[key]}`}>{label}</span>
              <details className={styles.rowDetails}><summary>Почему</summary>
                <ul>{[...row.explanations, ...row.warnings].map((text, index) => <li key={index}>{text}</li>)}</ul>
              </details>
              <p className={styles.printReason}>{row.category === "review_required" && reviewAction(row)}</p>
            </td>
          </tr>;
        }))}</tbody>
      </table>
    </div>
    <p className={styles.hint}>Плюс в колонке «Разница» означает больше часов в принимающем плане. Прочерк означает, что разницу нельзя посчитать.</p>
      </div>
    </div>
    <TransferQuestions missing={noCompleted ? [] : missing} review={review} />
    {result.assistantContext && <ReportAssistant key={result.assistantContext} context={result.assistantContext} exampleCourse={result.rows[0]?.target.name} />}
  </section>;
}
