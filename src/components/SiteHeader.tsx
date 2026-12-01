"use client";
import { useRef, useState } from "react";
import InterfaceIcon from "./InterfaceIcon";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import styles from "./SiteHeader.module.css";

const links = [{ href: "/", label: "Главная" }, { href: "/universities", label: "Вузы Москвы" }, { href: "/compare", label: "Сравнение" }, { href: "/sources", label: "Источники" }, { href: "/about", label: "О проекте" }];
export default function SiteHeader({ signedIn }: { signedIn: boolean }) {
  const pathname = usePathname();
  const [menuPath, setMenuPath] = useState<string | null>(null);
  const menuOpen = menuPath === pathname;
  const menuButton = useRef<HTMLButtonElement>(null);
  const isAuth = pathname === "/login" || pathname === "/register";
  return <><a className={styles.skip} href="#main-content">К содержимому</a><header id="site-top" tabIndex={-1} className={styles.header} onKeyDown={(event) => {
    if (event.key === "Escape" && menuOpen) {
      setMenuPath(null);
      menuButton.current?.focus();
    }
  }}><div className={styles.inner}>
    <Link className={styles.brand} href="/" aria-label="ВузМост — главная">
      <Image className={styles.logo} src="/favicon.ico?v=owl" alt="" width={40} height={40} loading="eager" unoptimized />
      ВузМост
    </Link>
    {!isAuth && <button className={styles.menu} type="button" ref={menuButton}
      aria-label={menuOpen ? "Закрыть меню" : "Открыть меню"} aria-expanded={menuOpen}
      aria-controls="site-navigation" onClick={() => setMenuPath(menuOpen ? null : pathname)}>
      <InterfaceIcon name={menuOpen ? "close" : "menu"} />
    </button>}
    {!isAuth && <nav id="site-navigation" className={styles.nav} data-open={menuOpen} aria-label="Главная навигация">
      {links.map(({ href, label }) => <Link key={href} href={href} onClick={() => setMenuPath(null)}
        aria-current={pathname === href ? "page" : undefined}>{label}</Link>)}
    </nav>}
    <Link className={`${styles.start} ${signedIn ? styles.signedIn : styles.guest}`} href={signedIn ? "/account" : "/login"} aria-label={signedIn ? "Вы вошли · Кабинет" : "Гость · Войти"}>
      <span className={styles.statusDot} aria-hidden="true" />
      <span className={styles.fullStatus}>{signedIn ? "Вы вошли · Кабинет" : "Гость · Войти"}</span>
      <span className={styles.shortStatus} aria-hidden="true">{signedIn ? "Кабинет" : "Войти"}</span>
    </Link>
  </div></header></>;
}
