"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  emailSchema, invalidEmailMessage, maxEmailLength, maxPasswordLength, minRegistrationPasswordLength,
  registrationEmailDomainMessage, registrationEmailSchema,
} from "@/contracts/account-schemas";
import { accountApi } from "@/lib/account-client";
import { withTargetUniversity } from "@/lib/target-university";
import styles from "./Account.module.css";

export default function AuthForm({ mode, targetUniversity }: { mode: "login" | "register"; targetUniversity?: string }) {
  const registering = mode === "register";
  const router = useRouter();
  const active = useRef<AbortController | null>(null);
  const emailInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [emailError, setEmailError] = useState("");
  useEffect(() => () => active.current?.abort(), []);

  function showEmailError(message: string) {
    setError("");
    setEmailError(message);
    emailInput.current?.focus();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (active.current) return;
    const form = new FormData(event.currentTarget);
    const email = (registering ? registrationEmailSchema : emailSchema).safeParse(form.get("email"));
    const password = String(form.get("password") || "");
    if (!email.success) {
      const unsupportedDomain = email.error.issues[0]?.message === registrationEmailDomainMessage;
      showEmailError(unsupportedDomain ? registrationEmailDomainMessage : invalidEmailMessage);
      return;
    }
    if (registering && password !== form.get("confirmation")) { setError("Пароли не совпадают."); return; }
    const controller = new AbortController();
    active.current = controller;
    setBusy(true); setError("");
    try {
      const body = { email: email.data, password };
      if (registering) await accountApi.register({ ...body, name: String(form.get("name") || "") }, controller.signal);
      else await accountApi.login(body, controller.signal);
      if (!controller.signal.aborted) { router.replace(targetUniversity ? withTargetUniversity("/compare", targetUniversity) : "/account"); router.refresh(); }
    } catch (reason) {
      if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "Не удалось войти. Попробуйте ещё раз.");
    } finally {
      active.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  return <div className={styles.columns}>
    <section className={styles.intro}>
      <span className={styles.eyebrow}>Ваш следующий шаг</span>
      <h1>{registering ? "Знакомьтесь с ВузМостом" : "С возвращением в ВузМост"}</h1>
      <p>Сопоставляйте учебные планы и разбирайтесь в различиях перед переводом в другой университет.</p>
      <p className={styles.note}>Войдите или создайте аккаунт, чтобы открыть каталог и сравнение программ.</p>
    </section>
    <section className={styles.card} aria-label={registering ? "Регистрация" : "Вход"}>
      <form onSubmit={submit} className={styles.form}>
        {registering && <label className={styles.field} htmlFor="auth-name">Как к вам обращаться
          <input id="auth-name" name="name" autoComplete="name" maxLength={80} required disabled={busy} />
        </label>}
        <label className={styles.field} htmlFor="auth-email">Электронная почта
          <input ref={emailInput} id="auth-email" name="email" type="email" autoComplete="username" maxLength={maxEmailLength} required disabled={busy}
            placeholder="name@gmail.com" aria-invalid={Boolean(emailError) || undefined}
            aria-describedby={emailError ? "auth-email-error" : registering ? "auth-email-hint" : undefined}
            onChange={() => setEmailError("")}
            onInvalid={(event) => { event.preventDefault(); showEmailError(invalidEmailMessage); }} />
          {emailError ? <span id="auth-email-error" className={styles.error} role="alert">{emailError}</span>
            : registering && <span id="auth-email-hint" className={styles.hint}>{registrationEmailDomainMessage}</span>}
        </label>
        <label className={styles.field} htmlFor="auth-password">Пароль
          <input id="auth-password" name="password" type="password" autoComplete={registering ? "new-password" : "current-password"}
            minLength={registering ? minRegistrationPasswordLength : 1} maxLength={maxPasswordLength} required disabled={busy} aria-describedby={registering ? "password-hint" : undefined} />
          {registering && <span id="password-hint" className={styles.hint}>Минимум {minRegistrationPasswordLength} символов.</span>}
        </label>
        {registering && <label className={styles.field} htmlFor="auth-confirmation">Повторите пароль
          <input id="auth-confirmation" name="confirmation" type="password" autoComplete="new-password" minLength={minRegistrationPasswordLength} maxLength={maxPasswordLength} required disabled={busy} />
        </label>}
        {error && <p role="alert" className={styles.error}>{error}</p>}
        <button className={styles.button} disabled={busy}>{busy ? "Подождите…" : registering ? "Создать аккаунт" : "Войти"}</button>
        {busy && <span role="status" className={styles.hint}>{registering ? "Создаём аккаунт…" : "Проверяем данные…"}</span>}
      </form>
      {!registering && <p className={styles.switch}><Link className="button-secondary" href={withTargetUniversity("/forgot-password", targetUniversity)}>Забыли пароль?</Link></p>}
      <p className={styles.switch}>{registering ? "Уже есть аккаунт? " : "Пока нет аккаунта? "}<Link className="button-secondary" href={withTargetUniversity(registering ? "/login" : "/register", targetUniversity)}>{registering ? "Войти" : "Зарегистрироваться"}</Link></p>
    </section>
  </div>;
}
