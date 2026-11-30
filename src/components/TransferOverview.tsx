import type { CSSProperties } from "react";
import type { ComparisonResponse } from "@/contracts/schemas";
import styles from "./ComparisonForm.module.css";

const percentage = new Intl.NumberFormat("ru-RU", { style: "percent", maximumFractionDigits: 1 });

const parts = [
  { key: "possible_match", label: "Кандидаты на перезачёт", color: styles.overviewMatch },
  { key: "not_found", label: "Без пары", color: styles.overviewMissing },
  { key: "review_required", label: "Нужно уточнить", color: styles.overviewReview },
] as const;

export default function TransferOverview({ summary, pairedCount }: {
  summary: ComparisonResponse["summary"];
  pairedCount: number;
}) {
  const missingShare = summary.total > 0 ? summary.not_found / summary.total : 0;
  const reviewShare = summary.total > 0 ? summary.review_required / summary.total : 0;
  const ringStops = {
    "--missing-end": `${missingShare * 100}%`,
    "--review-end": `${(missingShare + reviewShare) * 100}%`,
  } as CSSProperties;

  return (
    <section className={styles.overview} aria-labelledby="transfer-overview">
      <div className={styles.overviewHeader}>
        <h3 id="transfer-overview">Итоги по дисциплинам</h3>
        <p>Найдено пар: <strong>{pairedCount} из {summary.total}</strong></p>
      </div>
      <div className={summary.total > 0 ? styles.overviewLayout : undefined}>
        {summary.total > 0 && (
          <div className={styles.overviewRing} style={ringStops} role="img"
            aria-label={`Диаграмма результатов: ${percentage.format(missingShare)} дисциплин без пары`}>
            <div aria-hidden="true">
              <strong>{percentage.format(missingShare)}</strong>
              <span>без пары</span>
            </div>
          </div>
        )}
        <dl className={styles.overviewLegend}>
          {parts.map(({ key, label, color }) => (
            <div key={key} className={color}>
              <dt>{label}</dt>
              <dd>{summary[key]}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
