import Link from "next/link";
import { redirect } from "next/navigation";
import AccountFrame from "@/components/account/AccountFrame";
import { pageUser } from "@/server/account/sessions";
import { listComparisons } from "@/server/account/comparisons";
import { comparisonPercentage } from "@/lib/comparison-percentages";
import styles from "@/components/account/Account.module.css";

const dateFormat = new Intl.DateTimeFormat("ru-RU", { dateStyle: "medium", timeZone: "Europe/Moscow" });
const metrics = [
  { key: "not_found", label: "Без пары" },
  { key: "review_required", label: "Уточнить" },
  { key: "possible_match", label: "Кандидаты на перезачёт" },
] as const;

const abbreviations = [
  [/^Московский авиационный институт/i, "МАИ"],
  [/^МГТУ имени Н\. Э\. Баумана/i, "МГТУ им. Баумана"],
  [/^Финансовый университет/i, "Финансовый университет"],
  [/^Национальный институт бизнеса/i, "НИБ"],
  [/^Свято-Филаретовский институт/i, "СФИ"],
  [/^Национальный исследовательский Томский государственный университет/i, "ТГУ"],
  [/^Томский государственный университет систем управления/i, "ТУСУР"],
  [/^Горно-Алтайский государственный университет/i, "ГАГУ"],
  [/^Институт Дружбы народов Кавказа/i, "ИДНК"],
  [/^Демонстрационный университет Северный/i, "Северный"],
  [/^Демонстрационный университет Центральный/i, "Центральный"],
  [/^РУТ \(МИИТ\)/i, "РУТ (МИИТ)"],
  [/^(МГУ|МИФИ|НИЯУ МИФИ|НИУ ВШЭ|МГИМО|РУДН|НИТУ МИСИС|МИСИС|МГУТУ|МФТИ|МАИ)(?!\p{L})/iu, null],
] as const;

function programLabel(label: string) {
  const separator = label.indexOf(" · ");
  if (separator < 0) return { short: label, program: null };
  const university = label.slice(0, separator);
  const program = label.slice(separator + 3);
  for (const [pattern, short] of abbreviations) {
    const match = university.match(pattern);
    if (match) return { short: short ?? match[1], program };
  }
  return { short: university.replace(/\s*\(Москва\)$/u, ""), program };
}

export default async function SavedComparisonsPage() {
  const user = await pageUser();
  if (!user) redirect("/login");
  const comparisons = listComparisons(user.id);
  return <AccountFrame><section className={styles.card}>
    <Link className={styles.historyBack} href="/account">← Личный кабинет</Link>
    <h1>Мои сравнения</h1>
    {comparisons.length === 0
      ? <p>Здесь появятся ваши отчёты после первого сравнения.</p>
      : <ul className={styles.history}>{comparisons.map((entry) => {
        const source = programLabel(entry.source);
        const target = programLabel(entry.target);
        const summary = entry.summary;
        return <li key={entry.id}>
          <Link className={styles.historyLink} href={`/account/comparisons/${entry.id}`}>
            <span className={styles.historyRoute}>
              <span title={entry.source}><strong>{source.short}</strong>{source.program && <small>{source.program}</small>}</span>
              <span className={styles.historyArrow} aria-label="в">→</span>
              <span title={entry.target}><strong>{target.short}</strong>{target.program && <small>{target.program}</small>}</span>
            </span>
            {summary && summary.total > 0 ? <span className={styles.historyMetrics} aria-label="Доли дисциплин принимающего плана">
              {metrics.map(({ key, label }) => <span key={key} data-metric={key}>
                <strong>{comparisonPercentage.format(summary[key] / summary.total)}</strong> {label}
              </span>)}
            </span> : <span className={styles.historyUnavailable}>Нет данных для расчёта процентов</span>}
            <time dateTime={new Date(entry.createdAt).toISOString()}>{dateFormat.format(entry.createdAt)}</time>
          </Link>
        </li>;
      })}</ul>}
    <Link className={styles.button} href="/compare">Новое сравнение</Link>
  </section></AccountFrame>;
}
