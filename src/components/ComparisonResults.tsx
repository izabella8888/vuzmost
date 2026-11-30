"use client";

import Link from "next/link";
import type { ComparisonResponse } from "@/contracts/schemas";
import { useEffect, useRef, type Ref } from "react";
import { fullCourseTopicsWarning } from "@/lib/course-period";
import styles from "./ComparisonForm.module.css";
import ReportAssistant from "./ReportAssistant";
import TransferOverview from "./TransferOverview";
import TransferQuestions from "./TransferQuestions";

const categories = [
  ["not_found", "Без пары"],
  ["review_required", "Требуется проверка"],
  ["possible_match", "Возможное совпадение"],
] as const;
const hours = (value: number | null) => value === null ? "—" : String(value);
const signed = (value: number) => value > 0 ? `+${value}` : String(value);

type Props = {
  result: ComparisonResponse;
  headingRef?: Ref<HTMLHeadingElement>;
  onBack?: () => void;
  context: { source: string; target: string; semester: number; sourceSemester?: number; requestedMode?: "local" | "hybrid"; completedCount?: number; demo: boolean; partial: boolean };
};

export default function ComparisonResults({ result, headingRef, context, onBack }: Props) {
  const fullReport = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const details = fullReport.current;
    if (!details) return;
    let wasOpen: boolean | undefined;
    const beforePrint = () => {
      wasOpen ??= details.open;
      details.open = true;
    };
    const afterPrint = () => {
      if (wasOpen !== undefined) details.open = wasOpen;
      wasOpen = undefined;
    };
    window.addEventListener("beforeprint", beforePrint);
    window.addEventListener("afterprint", afterPrint);
    return () => {
      window.removeEventListener("beforeprint", beforePrint);
      window.removeEventListener("afterprint", afterPrint);
    };
  }, []);

  const missing = result.rows.filter((row) => row.category === "not_found");
  const review = result.rows.filter((row) => row.category === "review_required");
  const noCompleted = context.completedCount === 0;
  return <section className={`${styles.section} ${styles.report}`} aria-labelledby="results-title">
    <div className={styles.reportActions}>
      {onBack ? <button type="button" className={styles.secondary} onClick={onBack}>← К дисциплинам</button> : <Link href="/account/comparisons">← Мои сравнения</Link>}
      <button type="button" className={styles.primary} onClick={() => window.print()}>Сохранить в PDF</button>
    </div>
    <h2 id="results-title" tabIndex={-1} ref={headingRef}>Результаты сравнения</h2>
    {result.savedId && <p className={styles.reportActions}><Link href={`/account/comparisons/${result.savedId}`}>Отчёт сохранён в «Моих сравнениях»</Link></p>}
    {result.saveFailed && <p role="alert">Не удалось сохранить отчёт в кабинете. Его можно сохранить в PDF.</p>}
    <p className={styles.hint}><strong>Откуда:</strong> {context.source}
      {context.sourceSemester && ` · по ${context.sourceSemester}-й семестр`}</p>
    <p className={styles.hint}><strong>Куда:</strong> {context.target} · {context.semester === 1 ? "1-й семестр" : `семестры 1–${context.semester}`}</p>
    {context.demo && <p className={styles.draft}>Демонстрационный расчёт. В сравнении есть вымышленный план.</p>}
    {context.partial && <p className={styles.hint}>Отчёт охватывает обязательные дисциплины, загруженные в каталог за выбранные семестры. Решение о перезачёте принимает принимающий вуз.</p>}
    {noCompleted && result.rows.length > 0 && <p className={styles.draft}>Не отмечено ни одного пройденного предмета. Сейчас список включает все дисциплины выбранного периода. Отметьте свои предметы, чтобы уточнить список.</p>}
    <TransferOverview summary={result.summary} completedCount={context.completedCount}
      pairedCount={result.rows.filter(({ match }) => match !== null).length} />
    <section className={styles.debtBlock} aria-labelledby="debt-title">
      <h3 id="debt-title">Дисциплины без пары среди отмеченных <span>{missing.length}</span></h3>
      {missing.length === 0
        ? <p>{result.rows.length ? "Предметов без аналога среди отмеченных дисциплин нет." : "Для выбранного периода нет дисциплин в каталоге."}</p>
        : <>
          <ul className={styles.actionList}>{[...missing].sort((a, b) => a.target.semester - b.target.semester).map(({ target }) => <li key={target.id}>
            <strong>{target.name}</strong>
            <span>{target.semester}-й семестр</span>
          </li>)}</ul>
          <p className={styles.hint}>В отмеченных дисциплинах для этих предметов нет аналога. Окончательный список к сдаче утверждает вуз.</p>
        </>}
    </section>
    {review.length > 0 && <section className={styles.reviewBlock} aria-labelledby="review-title">
      <h3 id="review-title">Уточнить перезачёт в вузе <span>{review.length}</span></h3>
      <ul className={styles.actionList}>{review.map(({ target, match, warnings }) => {
        const deficit = target.hours !== null && match?.hours != null ? target.hours - match.hours : null;
        return <li key={target.id}>
          <div><strong>{target.name}</strong>
            {match && target.name !== match.name && <div className={styles.hint}>Пройдено · {match.name}</div>}
          </div>
          <span>{warnings.includes(fullCourseTopicsWarning) ? fullCourseTopicsWarning
            : deficit !== null && deficit > 0 ? "Нагрузка меньше, уточните условия перезачёта"
            : match && deficit === null ? "Не хватает данных о часах для сравнения"
              : match && target.name === match.name && deficit === 0 ? "Названия и часы совпадают. Уточните содержание"
              : match ? "Есть похожий предмет, условия перезачёта нужно проверить"
              : "Похожий предмет уже учтён в другой строке"}</span>
        </li>;
      })}</ul>
    </section>}
    {context.requestedMode === "hybrid" && result.mode === "local" &&
      <p className={styles.hint}>ИИ не использовался: для сопоставления нужны темы и у пройденных, и у принимающих дисциплин. Показано локальное сравнение.</p>}
    {result.mode === "hybrid" && <p className={styles.hint}>Темы сопоставлялись по смыслу с помощью ИИ. Часы проверил ВузМост.</p>}
    {result.mode === "local_fallback" && <p className={styles.hint}>Не удалось применить ИИ. Показано локальное сравнение.</p>}
    <TransferQuestions missing={missing} review={review} />
    <details ref={fullReport} className={styles.fullReport}>
      <summary>Все соответствия и расчёт часов</summary>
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
            </td>
          </tr>;
        }))}</tbody>
      </table>
    </div>
    <p className={styles.hint}>Плюс в колонке «Разница» означает больше часов в принимающем плане. Прочерк означает, что разницу нельзя посчитать.</p>
    </details>
    {result.assistantContext && <ReportAssistant key={result.assistantContext} context={result.assistantContext} />}
  </section>;
}
