import type { CSSProperties } from "react";
import type { ComparisonResponse } from "@/contracts/schemas";
import styles from "./ComparisonForm.module.css";

const percentage = new Intl.NumberFormat("ru-RU", { style: "percent", maximumFractionDigits: 1 });

const parts = [
  { key: "not_found", label: "Без найденной пары", color: styles.overviewMissing },
  { key: "review_required", label: "Уточнить перезачёт", color: styles.overviewReview },
  { key: "possible_match", label: "Кандидаты на перезачёт", color: styles.overviewMatch },
] as const;

export default function TransferOverview({ summary, completedCount, pairedCount }: {
  summary: ComparisonResponse["summary"];
  completedCount?: number;
  pairedCount: number;
}) {
  if (!summary.total || completedCount === 0) return null;

  const missing = summary.not_found;
  const ringStops = {
    "--missing-end": `${missing / summary.total * 100}%`,
    "--review-end": `${(missing + summary.review_required) / summary.total * 100}%`,
  } as CSSProperties;

  return (
    <section className={styles.overview} aria-labelledby="transfer-overview">
      <h3 id="transfer-overview">Результат по дисциплинам</h3>
      <div className={styles.overviewLayout}>
        <div className={styles.overviewRing} style={ringStops} aria-hidden="true">
          <div>
            <strong>{percentage.format(missing / summary.total)}</strong>
            <span>без пары</span>
          </div>
        </div>
        <div className={styles.overviewBreakdown}>
          <p>Дисциплины принимающего плана в расчёте · <strong>{summary.total}</strong></p>
          <p>Найдено пар · <strong>{pairedCount}</strong></p>
          <dl className={styles.overviewLegend}>
            {parts.map(({ key, label, color }) => (
              <div key={key}>
                <dt><span className={color} aria-hidden="true" />{label}</dt>
                <dd>{summary[key]}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
      {completedCount !== undefined && completedCount > 0 &&
        <p className={styles.overviewRatio}>
          Отмечено пройденных дисциплин · {completedCount}
        </p>}
      {summary.review_required > 0 &&
        <p className={styles.hint}>Найденные пары включают дисциплины, по которым вузу ещё нужно уточнить условия перезачёта.</p>}
    </section>
  );
}
