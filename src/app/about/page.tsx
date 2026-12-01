import Link from "next/link";
import styles from "../interior.module.css";

export const metadata = { title: "О проекте — ВузМост" };

export default function AboutPage() {
  return (
    <main id="main-content" className={styles.page}>
      <div className={styles.pageHeading}>
        <span className={styles.eyebrow}>О проекте UniVerse</span>
        <h1>Перевод — это шаг вперёд.<br /><span>А не в неизвестность.</span></h1>
        <p>ВузМост помогает разобраться в различиях учебных программ перед переводом.</p>
        <Link className="button-primary" href="/compare">Попробовать сравнение →</Link>
      </div>

      <section className={styles.aboutFlow} aria-labelledby="flow-title">
        <h2 id="flow-title">Как читаются два учебных плана</h2>
        <div className={styles.flowGrid}>
          <div className={styles.flowNode}>
            <h3><span aria-hidden="true">📚</span> Что сравниваем</h3>
            <ul><li>Названия дисциплин</li><li>Темы</li><li>Учебную нагрузку</li></ul>
          </div>
          <span className={styles.flowArrow} aria-hidden="true">→</span>
          <div className={styles.flowNode}>
            <h3><span aria-hidden="true">📊</span> Что в отчёте</h3>
            <ul><li>Кандидаты на перезачёт</li><li>Что уточнить в вузе</li><li>Дисциплины без пары</li></ul>
          </div>
        </div>
      </section>

      <section className={styles.aboutLimits} aria-labelledby="limits-title">
        <h2 id="limits-title">Что важно знать</h2>
        <p>Решение о перезачёте принимает принимающий вуз. ИИ помогает сопоставить содержание, а отчёт даёт предварительную оценку.</p>
        <p>Демонстрационные планы отмечены в каталоге. Ссылки на документы загруженных программ собраны в разделе «Источники».</p>
        <p><Link className={styles.aboutDemoLink} href="/account/mcp">Демонстрация MCP →</Link> · после входа в аккаунт</p>
      </section>
    </main>
  );
}
