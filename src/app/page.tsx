import Link from "next/link";
import CatalogSelection from "@/components/CatalogSelection";
import styles from "./page.module.css";

export default function HomePage() {
  return (
    <div className={styles.shell}>
      <header className={styles.header}>
        <Link className={styles.brand} href="/" aria-label="ВузМост — главная"><span className={styles.logo} aria-hidden="true">ВМ</span>ВузМост</Link>
        <span className={styles.team}>UniVerse · учебный прототип</span>
      </header>
      <main className={styles.main}>
        <span className={styles.eyebrow}>МЕЖДУ ВУЗАМИ — БОЛЬШЕ ЯСНОСТИ</span>
        <h1>Новый университет.<br /><span>Понятный следующий шаг.</span></h1>
        <p className={styles.intro}>Сопоставьте пройденные дисциплины с учебным планом другого вуза и узнайте, что стоит уточнить перед переводом.</p>
        <section className={styles.status} aria-labelledby="status-title">
          <div className={styles.statusTop}><span className={styles.badge}>Учебный прототип</span><span>Локальное сравнение</span></div>
          <h2 id="status-title">Строим мост к вашему переводу</h2>
          <p>Выберите программы, укажите пройденные предметы и сравните содержание и учебную нагрузку.</p>
          <ol className={styles.steps}>
            <li><span>01</span><div><strong>Текущая программа</strong><p>Выберите вуз и направление, где учитесь.</p></div></li>
            <li><span>02</span><div><strong>Принимающий вуз</strong><p>Укажите программу, на которую хотите перевестись.</p></div></li>
            <li><span>03</span><div><strong>Предварительная оценка</strong><p>Изучите соответствия и вопросы для обсуждения с вузом.</p></div></li>
          </ol>
          <p className={styles.note}>В каталоге — подготовленные демонстрационные планы. Они помогают проверить сценарий и не являются официальными документами вузов.</p>
        </section>
        <CatalogSelection />
        <aside className={styles.disclaimer}>Решение о перезачёте принимает принимающий университет. Выводы сервиса предварительные и не заменяют официальную проверку.</aside>
      </main>
      <footer className={styles.footer}><span>ВузМост</span><span>Команда UniVerse · 2026</span></footer>
    </div>
  );
}
