import Link from "next/link";
import styles from "./home.module.css";

export default function HomePage() {
  return (
    <main id="main-content" className={styles.home}>
      <section className={styles.hero}>
        <div><span className={styles.eyebrow}>✦ Новая глава студенческой жизни</span>
          <h1>Другой вуз.<br />Тот же ты.<br /><span>Больше возможностей.</span></h1>
          <p className={styles.lead}>Сравни учебные планы и узнай, какие предметы могут зачесть и что стоит уточнить.</p>
          <div className={styles.buttons}><Link className="button-primary" href="/compare">Построить мой маршрут ↗</Link><Link className={styles.textLink} href="/about">Как это работает →</Link></div>
          <p className={styles.heroNote}>Для сравнения войди или создай аккаунт.</p>
        </div>
        <div className={styles.artwork} aria-label="Маршрут перевода">
          <div className={styles.artLabel}><span aria-hidden="true">🧭</span> Маршрут перевода</div><div className={styles.orbit} aria-hidden="true" />
          <div className={`${styles.campus} ${styles.campusStart}`}><span className={styles.campusEmoji} aria-hidden="true">🏛️</span><span className={styles.campusTag}>Точка А</span><strong>Текущий вуз</strong></div>
          <div className={styles.routeArrow} aria-hidden="true">↘</div>
          <div className={`${styles.campus} ${styles.campusEnd}`}><span className={styles.campusEmoji} aria-hidden="true">🎓</span><span className={styles.campusTag}>Точка Б</span><strong>Принимающий вуз</strong></div>
        </div>
      </section>
      <section className={styles.universities} aria-labelledby="universities-title">
        <div>
          <h2 id="universities-title">Какой московский вуз тебе ближе?</h2>
          <p>Узнай, чем живут вузы из каталога и какие истории стоят за их названиями.</p>
        </div>
        <Link className="button-primary" href="/universities">Факты о вузах →</Link>
      </section>
      <section className={styles.how} aria-labelledby="how-title">
        <div className={styles.sectionHeading}><h2 id="how-title">Три шага через ВузМост</h2></div>
        <ol className={styles.steps} role="list">
          <li className={styles.step}>
            <span className={styles.stepNumber} aria-hidden="true">01</span>
            <h3>Найди свои программы</h3>
            <p>Выбери текущий и принимающий вузы и направления.</p>
          </li>
          <li className={styles.step}>
            <span className={styles.stepNumber} aria-hidden="true">02</span>
            <h3>Отметь пройденное</h3>
            <p>Выбери предметы из плана или добавь свои.</p>
          </li>
          <li className={styles.step}>
            <span className={styles.stepNumber} aria-hidden="true">03</span>
            <h3>Разберись в разнице</h3>
            <p>Посмотри соответствия и вопросы для принимающего вуза.</p>
          </li>
        </ol>
      </section>
      <section className={styles.bottomBanner}><div><h2>Готов сравнить учебные планы?</h2></div><Link className="button-primary" href="/compare">Начать сравнение →</Link></section>
      <p className={styles.disclaimer}>ВузМост даёт предварительную оценку. Окончательное решение о перезачёте принимает университет.</p>
    </main>
  );
}
