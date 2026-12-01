"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { maxPasswordLength, minRegistrationPasswordLength } from "@/contracts/account-schemas";
import { accountApi } from "@/lib/account-client";
import { withTargetUniversity } from "@/lib/target-university";
import styles from "./Account.module.css";

const titles = {
  email: "Восстановление пароля",
  code: "Введите код из письма",
  password: "Придумайте новый пароль",
  done: "Пароль обновлён",
};

export default function PasswordResetForm({ targetUniversity }: { targetUniversity?: string }) {
  const [step, setStep] = useState<keyof typeof titles>("email");
  const [email, setEmail] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  useEffect(() => { if (step !== "email") heading.current?.focus(); }, [step]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (active.current || step === "done") return;
    const form = new FormData(event.currentTarget);
    const password = String(form.get("password") ?? "");
    if (step === "password" && password !== form.get("confirmation")) {
      setError("Пароли не совпадают.");
      return;
    }

    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setError("");
    try {
      if (step === "email") {
        const address = String(form.get("email") ?? "").trim().toLowerCase();
        await accountApi.forgotPassword(address, controller.signal);
        setEmail(address);
        setStep("code");
      } else if (step === "code") {
        const result = await accountApi.verifyCode(email, String(form.get("code") ?? ""), controller.signal);
        setResetToken(result.resetToken);
        setStep("password");
      } else {
        await accountApi.resetPassword({ email, resetToken, password }, controller.signal);
        setResetToken("");
        setStep("done");
      }
    } catch (reason) {
      if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "Попробуйте ещё раз.");
    } finally {
      active.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  return <div className={styles.columns}>
    <section className={styles.intro}>
      <h1 ref={heading} tabIndex={-1}>{titles[step]}</h1>
      {step === "email" && <p>Введите почту, которую указали при регистрации.</p>}
      {step === "code" && <p>Если к {email} привязан аккаунт, письмо с кодом придёт на этот адрес. Проверьте папку «Спам».</p>}
      {step === "password" && <p>После смены пароля понадобится заново войти на всех устройствах.</p>}
      {step === "done" && <p>Теперь можно войти с новым паролем.</p>}
    </section>
    <section className={styles.card} aria-label={titles[step]}>
      {step !== "done" && <form key={step} className={styles.form} onSubmit={submit} aria-busy={busy}>
        {step === "email" && <label className={styles.field}>Email
          <input name="email" type="email" autoComplete="email" maxLength={254} defaultValue={email} required disabled={busy} />
        </label>}
        {step === "code" && <label className={styles.field}>Код из письма
          <input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{8}" maxLength={8} required disabled={busy} aria-describedby="reset-code-hint" />
          <span id="reset-code-hint" className={styles.hint}>8 цифр. Код действует 10 минут.</span>
        </label>}
        {step === "password" && <>
          <label className={styles.field}>Новый пароль
            <input name="password" type="password" autoComplete="new-password" minLength={minRegistrationPasswordLength} maxLength={maxPasswordLength} required disabled={busy} aria-describedby="reset-password-hint" />
            <span id="reset-password-hint" className={styles.hint}>От {minRegistrationPasswordLength} до {maxPasswordLength} символов.</span>
          </label>
          <label className={styles.field}>Повторите пароль
            <input name="confirmation" type="password" autoComplete="new-password" minLength={minRegistrationPasswordLength} maxLength={maxPasswordLength} required disabled={busy} />
          </label>
        </>}
        {error && <p role="alert" className={styles.error}>{error}</p>}
        <button className={styles.button} disabled={busy}>{busy ? "Подождите…" : { email: "Отправить код", code: "Проверить код", password: "Сохранить пароль" }[step]}</button>
        {(step === "code" || step === "password") && <button type="button" className={`button-secondary ${styles.resetLink}`} disabled={busy} onClick={() => {
          setError(""); setResetToken(""); setStep("email");
        }}>Запросить новый код</button>}
      </form>}
      <p className={styles.switch}><Link className="button-secondary" href={withTargetUniversity("/login", targetUniversity)}>{step === "done" ? "Войти с новым паролем" : "Вернуться ко входу"}</Link></p>
    </section>
  </div>;
}
