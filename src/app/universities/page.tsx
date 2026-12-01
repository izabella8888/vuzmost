import Link from "next/link";
import { withTargetUniversity } from "@/lib/target-university";
import { moscowUniversityIds } from "@/server/moscow-catalog";
import { facts } from "./facts";
import UniversitySearch from "./UniversitySearch";
import styles from "./universities.module.css";

export const metadata = { title: "Вузы Москвы — ВузМост" };

const aliases = {
  msu: ["Московский государственный университет", "Ломоносов"],
  bmstu: ["Московский государственный технический университет", "Бауманка"],
  mephi: ["Национальный исследовательский ядерный университет"],
  hse: ["Высшая школа экономики", "Вышка"],
  mgimo: ["Московский государственный институт международных отношений"],
  "financial-university": ["Финуниверситет", "Финансовый университет при Правительстве Российской Федерации", "ФУ"],
  rudn: ["Российский университет дружбы народов"],
  misis: ["Национальный исследовательский технологический университет", "НИТУ"],
  mai: [],
  miit: ["РУТ"],
  mgutm: ["Московский государственный университет технологий и управления", "Разумовский"],
  "nib-moscow": ["НИБ"],
} satisfies Record<(typeof moscowUniversityIds)[number], string[]>;

export default function UniversitiesPage() {
  return (
    <main id="main-content" className={styles.page}>
      <div className={styles.hero}>
        <Link href="/" className="button-secondary">← На главную</Link>
        <h1>Вузы Москвы поближе</h1>
        <p>У каждого вуза своя история. Откройте карточку, чтобы узнать больше о вузе и перейти к сравнению его программ.</p>
      </div>
      <UniversitySearch entries={moscowUniversityIds.map((id) => {
          const fact = facts[id];
          return { id, terms: [fact.name, ...aliases[id]], card: (
            <article className={styles.card}>
              <div className={styles.body}>
                <h2>{fact.name}</h2>
                <p className={styles.field}>{fact.field}</p>
                <p className={styles.fact}><strong>{fact.number}</strong>{fact.headline}</p>
                <details className={styles.details}>
                  <summary>Узнать больше</summary>
                  <div className={styles.reveal}>
                    <p>{fact.detail}</p>
                    <a className="button-secondary" href={fact.source} target="_blank" rel="noopener noreferrer">Источник вуза ↗</a>
                  </div>
                </details>
                <Link className={`button-secondary ${styles.compare}`} href={withTargetUniversity("/compare", id)}
                  aria-label={`Сравнить программы: ${fact.name}`}>
                  Сравнить программы →
                </Link>
              </div>
            </article>
          ) };
        })} />
    </main>
  );
}
