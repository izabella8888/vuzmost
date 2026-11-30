"use client";

import { useEffect, useRef, useState } from "react";
import { sourcesResponseSchema } from "@/contracts/source-schemas";
import type { z } from "zod";
import styles from "./SourceRegistry.module.css";

export default function SourceRegistry() {
  const [result, setResult] = useState<z.infer<typeof sourcesResponseSchema> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  async function load() {
    if (active.current) return;
    const controller = new AbortController(); active.current = controller;
    setBusy(true); setError(""); setResult(null);
    try {
      const response = await fetch("/api/sources", { cache: "no-store", signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]) });
      if (!response.ok) throw new Error("Не удалось загрузить справочник. Попробуйте ещё раз.");
      const data = sourcesResponseSchema.parse(await response.json());
      if (!controller.signal.aborted) setResult(data);
    } catch {
      if (!controller.signal.aborted) setError("Справочник временно недоступен. Сравнение программ продолжает работать.");
    } finally {
      active.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  return <section className={styles.section} aria-labelledby="source-title">
    <span className={styles.eyebrow}>📖 Основа реального каталога</span>
    <h1 id="source-title">За каждой программой —<br />конкретный источник.</h1>
    <p>Официальные страницы для подготовки реального каталога. Это подборка источников, а не уже подключённые программы. Данные документов ещё нужно извлечь и сверить.</p>
    <button onClick={load} disabled={busy}>{busy ? "Загружаем…" : result ? "Обновить справочник" : "Показать источники"}</button>
    {busy && <p role="status">Читаем справочник источников…</p>}
    {error && <p role="alert">{error}</p>}
    {result && <>
      <ul className={styles.list}>{result.items.map((item) => <li key={item.id}>
        <h2>{item.university}</h2><p>{item.program}</p><p className={styles.badge}>Подготовка к импорту</p>
        <p>{item.note}</p><a href={item.url} target="_blank" rel="noopener noreferrer">Официальная страница ↗</a>
      </li>)}</ul>
      {result.items.length === 0 && <p>В справочнике пока нет источников.</p>}
      <details><summary>Как загружены источники</summary>
        <p>Сторонний MCP: <code>{result.mcp.package}@{result.mcp.version}</code></p>
        <p>Транспорт: {result.mcp.transport}. Выполнен <code>tools/call → {result.mcp.tool}</code>, файл: <code>{result.mcp.file}</code>.</p>
        <p>MCP прочитал локальный справочник. Сайты вузов этим вызовом не скачивались.</p>
      </details>
    </>}
  </section>;
}
