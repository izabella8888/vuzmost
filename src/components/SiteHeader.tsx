"use client";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import styles from "./SiteHeader.module.css";

const links = [{ href: "/", label: "Главная" }, { href: "/universities", label: "Вузы Москвы" }, { href: "/compare", label: "Сравнение" }, { href: "/sources", label: "Источники" }, { href: "/about", label: "О проекте" }];
export default function SiteHeader({ signedIn }: { signedIn: boolean }) {
  const pathname = usePathname();
  const isAuth = pathname === "/login" || pathname === "/register";
  return <><a className={styles.skip} href="#main-content">К содержимому</a><header className={styles.header}><div className={styles.inner}>
    <Link className={styles.brand} href="/" aria-label="ВузМост — главная">
      <Image className={styles.logo} src="/favicon.ico?v=owl" alt="" width={40} height={40} loading="eager" unoptimized />
      ВузМост<span className={styles.brandDot}>.</span>
    </Link>
    {!isAuth && <><nav className={styles.nav} aria-label="Главная навигация">{links.map((link) => <Link key={link.href} href={link.href} aria-current={pathname === link.href ? "page" : undefined}>{link.label}</Link>)}</nav>
    </>}
    <Link className={`${styles.start} ${signedIn ? styles.signedIn : styles.guest}`} href={signedIn ? "/account" : "/login"}>
      <span className={styles.statusDot} aria-hidden="true" />
      {signedIn ? "Вы вошли · Кабинет" : "Гость · Войти"}
    </Link>
  </div></header></>;
}
