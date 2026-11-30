import Link from "next/link";
import { redirect } from "next/navigation";
import { pageUser } from "@/server/account/sessions";
import AccountFrame from "@/components/account/AccountFrame";
import LogoutButton from "@/components/account/LogoutButton";
import styles from "@/components/account/Account.module.css";

export default async function AccountPage() {
  const user = await pageUser();
  if (!user) redirect("/login");
  return <AccountFrame><section className={`${styles.card} ${styles.dashboard}`}>
    <span className={styles.eyebrow}>Личный кабинет</span>
    <h1>Здравствуйте, {user.name}!</h1>
    <p className={styles.muted}>Вы вошли в ВузМост. Сравните учебные планы и подготовьте вопросы для принимающего университета.</p>
    <dl className={styles.accountInfo}>
      <div><dt>Имя</dt><dd>{user.name}</dd></div>
      <div><dt>Email для входа</dt><dd>{user.email}</dd></div>
    </dl>
    <div className={styles.actions}><Link className={styles.button} href="/compare">Сравнить программы</Link><Link className={styles.button} href="/account/comparisons">Мои сравнения</Link><LogoutButton /></div>
  </section></AccountFrame>;
}
