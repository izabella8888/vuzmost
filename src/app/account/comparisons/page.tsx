import Link from "next/link";
import { redirect } from "next/navigation";
import AccountFrame from "@/components/account/AccountFrame";
import { pageUser } from "@/server/account/sessions";
import { listComparisons } from "@/server/account/comparisons";
import styles from "@/components/account/Account.module.css";

export default async function SavedComparisonsPage() {
  const user = await pageUser();
  if (!user) redirect("/login");
  const comparisons = listComparisons(user.id);
  return <AccountFrame><section className={styles.card}>
    <Link href="/account">← Личный кабинет</Link>
    <h1>Мои сравнения</h1>
    {comparisons.length === 0
      ? <p>Здесь появятся ваши отчёты после первого сравнения.</p>
      : <ul className={styles.history}>{comparisons.map((entry) => <li key={entry.id}>
        <time dateTime={new Date(entry.createdAt).toISOString()}>{new Intl.DateTimeFormat("ru-RU", { dateStyle: "medium", timeZone: "Europe/Moscow" }).format(entry.createdAt)}</time>
        <Link className={styles.historyLink} href={`/account/comparisons/${entry.id}`}>
          <span><strong>Откуда</strong> {entry.source}</span>
          <span><strong>Куда</strong> {entry.target}</span>
        </Link>
      </li>)}</ul>}
    <Link className={styles.button} href="/compare">Новое сравнение</Link>
  </section></AccountFrame>;
}
