import type { ComparisonResponse } from "@/contracts/schemas";
import styles from "./ComparisonForm.module.css";

const percentage = new Intl.NumberFormat("ru-RU", { style: "percent", maximumFractionDigits: 1 });

const parts = [
  { key: "not_found", label: "Без пары", color: styles.overviewMissing },
  { key: "review_required", label: "Нужно уточнить", color: styles.overviewReview },
  { key: "possible_match", label: "Кандидаты на перезачёт", color: styles.overviewMatch },
] as const;

export default function TransferOverview({ summary, pairedCount, noCompleted }: {
  summary: ComparisonResponse["summary"];
  pairedCount: number;
  noCompleted: boolean;
}) {
  const hasResults = summary.total > 0;
  const segments = parts.map((part, index) => {
    const share = hasResults ? summary[part.key] / summary.total : 0;
    const precedingCount = parts.slice(0, index).reduce((sum, { key }) => sum + summary[key], 0);
    return { ...part, share, offset: hasResults ? precedingCount / summary.total * 100 : 0 };
  });
  const missingPercentage = percentage.format(segments[0].share);

  return (
    <section className={styles.overview} aria-labelledby="transfer-overview">
      <div className={styles.overviewHeader}>
        <h3 id="transfer-overview">Итоги по дисциплинам</h3>
        <p>Найдено пар: <strong>{pairedCount} из {summary.total}</strong></p>
      </div>
      <div className={hasResults ? styles.overviewLayout : undefined}>
        {hasResults && (
          <div className={styles.overviewRing} role="img"
            aria-label={`Диаграмма результатов: ${missingPercentage} дисциплин без пары`}>
            <svg viewBox="0 0 120 120" width="120" height="120" aria-hidden="true">
              {segments.filter(({ share }) => share > 0).map(({ key, color, share, offset }) => (
                <circle key={key} className={color} cx="60" cy="60" r="52" pathLength="100"
                  fill="none" strokeWidth="12" stroke="var(--metric-color)"
                  strokeDasharray={`${share * 100} 100`} strokeDashoffset={-offset}
                  transform="rotate(-90 60 60)" />
              ))}
            </svg>
            <div aria-hidden="true">
              <strong>{missingPercentage}</strong>{" "}
              <span>{noCompleted ? "без пары" : "вероятные досдачи"}</span>
            </div>
          </div>
        )}
        <div>
          <dl className={styles.overviewLegend}>
            {segments.map(({ key, label, color, share }) => (
              <div key={key} className={color}>
                <dt>{label}</dt>
                <dd>
                  <strong>{summary[key]}</strong>
                  {hasResults && <>{" "}<span>({percentage.format(share)})</span></>}
                </dd>
              </div>
            ))}
          </dl>
          {hasResults && !noCompleted && <p className={styles.overviewCaption}>
            {summary.not_found} из {summary.total} дисциплин принимающего плана за выбранный период без пары.
            По дисциплинам на уточнении решение пока открыто.
          </p>}
        </div>
      </div>
    </section>
  );
}
