import Link from "next/link";
import { withTargetUniversity } from "@/lib/target-university";
import { moscowUniversityIds } from "@/server/moscow-catalog";
import { facts } from "./facts";
import styles from "./universities.module.css";

export const metadata = { title: "Вузы Москвы — ВузМост" };

export default function UniversitiesPage() {
  return (
    <main id="main-content" className={styles.page}>
      <div className={styles.hero}>
        <Link href="/" className={styles.back}>← На главную</Link>
        <h1>Вузы Москвы поближе</h1>
        <p>У каждого вуза своя история. Открой карточку, а если вуз заинтересует, посмотри, какие его программы можно сравнить с твоей.</p>
      </div>
      <section className={styles.grid} aria-label="Факты о вузах из каталога">
        {moscowUniversityIds.map((id) => {
          const fact = facts[id];
          return (
            <article key={id} className={styles.card}>
              <div className={styles.body}>
                <h2>{fact.name}</h2>
                <p className={styles.field}>{fact.field}</p>
                <p className={styles.fact}><strong>{fact.number}</strong>{fact.headline}</p>
                <details className={styles.details}>
                  <summary>Узнать больше</summary>
                  <div className={styles.reveal}>
                    <p>{fact.detail}</p>
                    <a href={fact.source} target="_blank" rel="noopener noreferrer">Источник вуза ↗</a>
                  </div>
                </details>
                <Link className={styles.compare} href={withTargetUniversity("/compare", id)}
                  aria-label={`Сравнить программы: ${fact.name}`}>
                  Сравнить программы →
                </Link>
              </div>
            </article>
          );
        })}
      </section>
    </main>
  );
}
