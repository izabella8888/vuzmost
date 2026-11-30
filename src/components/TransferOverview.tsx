import type { ComparisonResponse } from "@/contracts/schemas";
import styles from "./ComparisonForm.module.css";

const parts = [
  { key: "possible_match", label: "Кандидаты на перезачёт", color: styles.overviewMatch },
  { key: "not_found", label: "Без пары", color: styles.overviewMissing },
  { key: "review_required", label: "Нужно уточнить", color: styles.overviewReview },
] as const;

export default function TransferOverview({ summary, pairedCount }: {
  summary: ComparisonResponse["summary"];
  pairedCount: number;
}) {
  return (
    <section className={styles.overview} aria-labelledby="transfer-overview">
      <div className={styles.overviewHeader}>
        <h3 id="transfer-overview">Итоги по дисциплинам</h3>
        <p>Найдено пар: <strong>{pairedCount} из {summary.total}</strong></p>
      </div>
      <dl className={styles.overviewLegend}>
        {parts.map(({ key, label, color }) => (
          <div key={key} className={color}>
            <dt>{label}</dt>
            <dd>{summary[key]}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
