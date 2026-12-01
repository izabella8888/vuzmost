import Link from "next/link";
import InterfaceIcon from "@/components/InterfaceIcon";
import { readOfficialPrograms, withCatalog } from "@/server/catalog";
import { moscowUniversityIds } from "@/server/moscow-catalog";
import styles from "./home.module.css";

export const dynamic = "force-dynamic";

const moscowIds = new Set<string>(moscowUniversityIds);

export default function HomePage() {
  const catalog = withCatalog((database) => {
    const plans = readOfficialPrograms(database).items.filter(({ universityId }) => moscowIds.has(universityId));
    return { plans: plans.length, universities: new Set(plans.map(({ universityId }) => universityId)).size };
  });
  return (
    <main id="main-content" className={styles.home}>
      <section className={styles.hero}>
        <div><span className={styles.eyebrow}>Новая глава студенческой жизни</span>
          <h1>Другой вуз<br />Новый маршрут<br /><span>Больше возможностей</span></h1>
          <p className={styles.lead}>Сравните учебные планы и узнайте, какие предметы могут зачесть и что стоит уточнить.</p>
          <div className={styles.buttons}><Link className="button-primary" href="/compare">Построить мой маршрут ↗</Link><Link className="button-secondary" href="/about">Как это работает →</Link></div>
          <p className={styles.heroNote}>Для сравнения войдите или создайте аккаунт.</p>
        </div>
        <div className={styles.artwork} aria-label="Маршрут перевода">
          <div className={styles.artLabel}><InterfaceIcon name="compass" /> Маршрут перевода</div><div className={styles.orbit} aria-hidden="true" />
          <div className={`${styles.campus} ${styles.campusStart}`}><span className={styles.campusEmoji} aria-hidden="true"><InterfaceIcon name="university" /></span><span className={styles.campusTag}>Точка А</span><strong>Текущий вуз</strong></div>
          <div className={styles.routeArrow} aria-hidden="true">↘</div>
          <div className={`${styles.campus} ${styles.campusEnd}`}><span className={styles.campusEmoji} aria-hidden="true"><InterfaceIcon name="graduation" /></span><span className={styles.campusTag}>Точка Б</span><strong>Принимающий вуз</strong></div>
        </div>
      </section>
      <section className={styles.universities} aria-labelledby="universities-title">
        <div>
          <h2 id="universities-title">Какой московский вуз вам ближе?</h2>
          <p>Узнайте, чем живут вузы из каталога и какие истории стоят за их названиями.</p>
          {!(catalog instanceof Response) && catalog.plans > 0 &&
            <p className={styles.catalogCount}>Вузов в каталоге <strong>{catalog.universities}</strong> · Учебных планов <strong>{catalog.plans}</strong></p>}
        </div>
        <Link className="button-primary" href="/universities">Факты о вузах →</Link>
      </section>
      <section className={styles.how} aria-labelledby="how-title">
        <div className={styles.sectionHeading}><h2 id="how-title">Три шага через ВузМост</h2></div>
        <ol className={styles.steps} role="list">
          <li className={styles.step}>
            <span className={styles.stepNumber} aria-hidden="true">01</span>
            <h3>Найдите свои программы</h3>
            <p>Выберите текущий и принимающий вузы и направления.</p>
          </li>
          <li className={styles.step}>
            <span className={styles.stepNumber} aria-hidden="true">02</span>
            <h3>Отметьте пройденное</h3>
            <p>Выберите предметы из плана или добавьте свои.</p>
          </li>
          <li className={styles.step}>
            <span className={styles.stepNumber} aria-hidden="true">03</span>
            <h3>Разберитесь в разнице</h3>
            <p>Посмотрите соответствия и вопросы для принимающего вуза.</p>
          </li>
        </ol>
      </section>
      <section className={styles.bottomBanner}><div><h2>Готовы сравнить учебные планы?</h2></div><Link className="button-primary" href="/compare">Начать сравнение →</Link></section>
      <p className={styles.disclaimer}>ВузМост даёт предварительную оценку. Окончательное решение о перезачёте принимает университет.</p>
    </main>
  );
}
