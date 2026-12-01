"use client";

import Link from "next/link";
import AccountFrame from "@/components/account/AccountFrame";
import styles from "@/components/account/Account.module.css";

export default function AccountError({ reset }: { reset: () => void }) {
  return <AccountFrame><section className={styles.card}>
    <h1>Кабинет временно недоступен</h1><p>Не удалось загрузить данные. Попробуйте ещё раз чуть позже.</p>
    <div className={styles.actions}><button className={styles.button} onClick={reset}>Повторить</button><Link className="button-secondary" href="/">К сравнению программ</Link></div>
  </section></AccountFrame>;
}
