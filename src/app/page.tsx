import Link from "next/link";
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
        <p className={styles.intro}>Готовим сервис, который поможет сопоставить учебные планы и заранее оценить, какие дисциплины могут потребовать дополнительной проверки при переводе.</p>
        <section className={styles.status} aria-labelledby="status-title">
          <div className={styles.statusTop}><span className={styles.badge}>Этап 1 из 3</span><span>Основа проекта</span></div>
          <h2 id="status-title">Строим мост к вашему переводу</h2>
          <p>Сейчас подготовлен каркас приложения. Каталог вузов, база дисциплин и API будут подключены на следующем этапе.</p>
          <ol className={styles.steps}>
            <li><span>01</span><div><strong>Текущая программа</strong><p>Выберите вуз и направление, где учитесь.</p></div></li>
            <li><span>02</span><div><strong>Принимающий вуз</strong><p>Укажите программу, на которую хотите перевестись.</p></div></li>
            <li><span>03</span><div><strong>Предварительная оценка</strong><p>Изучите соответствия и вопросы для обсуждения с вузом.</p></div></li>
          </ol>
          <p className={styles.note}>Это план пользовательского сценария. Выбор программ и сравнение пока недоступны.</p>
        </section>
        <aside className={styles.disclaimer}>Решение о перезачёте принимает принимающий университет. Будущие выводы сервиса будут предварительными и не заменят официальную проверку.</aside>
      </main>
      <footer className={styles.footer}><span>ВузМост</span><span>Команда UniVerse · 2026</span></footer>
    </div>
  );
}
