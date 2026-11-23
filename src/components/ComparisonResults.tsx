import type { ComparisonResponse } from "@/contracts/schemas";
import type { Ref } from "react";
import styles from "./ComparisonForm.module.css";
import ReportAssistant from "./ReportAssistant";

const labels = { possible_match: "Возможное совпадение", review_required: "Требуется проверка", not_found: "Соответствие не найдено" };
const modeDescriptions: Record<ComparisonResponse["mode"], string> = {
  local: "В локальном режиме сопоставлены названия, формулировки тем и часы.",
  hybrid: "GigaChat сопоставил темы по смыслу. ВузМост проверил часы и выбрал пары.",
  local_fallback: "Сравнение с ИИ сейчас недоступно. Показан результат локального сравнения.",
};

type Props = { result: ComparisonResponse; headingRef: Ref<HTMLHeadingElement>; context: { source: string; target: string; semester: number; demo: boolean } };

export default function ComparisonResults({ result, headingRef, context }: Props) {
  return <section className={styles.results} aria-labelledby="results-title" aria-live="polite">
    <span className={styles.step}>04 · Предварительная оценка</span>
    <h2 id="results-title" tabIndex={-1} ref={headingRef}>Результаты сравнения</h2>
    <dl className={styles.context}>
      <div><dt>Откуда</dt><dd>{context.source}</dd></div>
      <div><dt>Куда</dt><dd>{context.target}</dd></div>
      <div><dt>Период принимающего плана</dt><dd>Семестры 1–{context.semester} включительно</dd></div>
    </dl>
    {context.demo && <p className={styles.draft}>Сравнение выполнено по демонстрационным учебным планам. Это вымышленные данные для проверки прототипа.</p>}
    <p className={styles.hint}>{modeDescriptions[result.mode]}</p>
    <dl className={styles.summary}>
      <div><dt>Всего в выбранном периоде</dt><dd>{result.summary.total}</dd></div>
      {Object.entries(labels).map(([key, label]) => <div key={key}><dt>{label}</dt><dd>{result.summary[key as keyof typeof labels]}</dd></div>)}
    </dl>
    <p>Предварительная академическая разница: без найденной пары — {result.summary.not_found}; требуют проверки — {result.summary.review_required}. Это не официальный список задолженностей. Часы предметов без пары указаны в таблице.</p>
    <p className={styles.hint}>«Возможное совпадение» отмечает кандидата на перезачёт. Статус «Требуется проверка» указывает на различия или нехватку сведений. «Соответствие не найдено» означает, что среди отмеченных предметов нет подходящей пары.</p>
    {result.rows.length === 0 ? <p>В выбранном периоде у принимающей программы нет дисциплин.</p> : <div className={styles.tableWrap} tabIndex={0} role="region" aria-label="Таблица соответствий, прокручивается по горизонтали">
      <table className={styles.table}>
        <caption>Дисциплины принимающей программы и найденные соответствия</caption>
        <thead><tr><th scope="col">Принимающая программа</th><th scope="col">Пройденный предмет</th><th scope="col">Оценка</th><th scope="col">Почему</th></tr></thead>
        <tbody>{result.rows.map((row) => <tr key={row.target.id}>
          <th scope="row">{row.target.name}<small>Семестр {row.target.semester} · {row.target.hours === null ? "Часы не указаны" : `${row.target.hours} акад. ч.`}</small></th>
          <td>{row.match ? <>{row.match.name}<small>{row.match.kind === "manual" ? "Добавлен вручную" : "Из текущего плана"} · {row.match.hours === null ? "Часы не указаны" : `${row.match.hours} акад. ч.`}</small></> : "Пара не назначена"}</td>
          <td><span className={`${styles.badge} ${styles[row.category]}`}>{labels[row.category]}</span></td>
          <td><ul>{row.explanations.map((text, index) => <li key={index}>{text}</li>)}{row.warnings.map((text, index) => <li key={`warning-${index}`} className={styles.warning}>{text}</li>)}</ul></td>
        </tr>)}</tbody>
      </table>
    </div>}
    <p className={styles.hint}>Решение о перезачёте принимает принимающий университет. Обсудите результаты с его учебным отделом.</p>
    {result.assistantContext && <ReportAssistant key={result.assistantContext} context={result.assistantContext} />}
  </section>;
}
