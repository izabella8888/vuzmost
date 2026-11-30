"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { accountApi } from "@/lib/account-client";
import styles from "./Account.module.css";

export default function LogoutButton() {
  const router = useRouter();
  const active = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => () => active.current?.abort(), []);
  async function logout() {
    if (active.current) return;
    const controller = new AbortController(); active.current = controller;
    setBusy(true); setError("");
    try {
      await accountApi.logout(controller.signal);
      if (!controller.signal.aborted) { router.replace("/login"); router.refresh(); }
    } catch (reason) {
      if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "Не удалось выйти. Попробуйте ещё раз.");
    } finally { active.current = null; if (!controller.signal.aborted) setBusy(false); }
  }
  return <div className={styles.logout}>
    <button type="button" onClick={logout} disabled={busy} className={`${styles.button} ${styles.secondary}`}>{busy ? "Выходим…" : "Выйти из аккаунта"}</button>
    {error && <p role="alert" className={styles.error}>{error}</p>}
  </div>;
}
