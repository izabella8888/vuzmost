"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { sourcesResponseSchema } from "@/contracts/source-schemas";
import type { z } from "zod";
import styles from "./SourceRegistry.module.css";

export default function SourceMcpCheck() {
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
      if (!response.ok) throw new Error();
      const data = sourcesResponseSchema.parse(await response.json());
      if (!controller.signal.aborted) setResult(data);
    } catch {
      if (!controller.signal.aborted) setError("Не удалось проверить MCP. Попробуйте ещё раз.");
    } finally {
      active.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  return <section className={styles.mcp} aria-label="Проверка стороннего MCP">
    <p>ВузМост читает через сторонний MCP реестр ссылок на учебные планы для страницы «Источники».</p>
    <button type="button" onClick={load} disabled={busy}>{busy ? "Проверяем…" : result ? "Повторить проверку MCP" : "Проверить MCP"}</button>
    {busy && <p role="status">Читаем реестр учебных планов через MCP…</p>}
    {error && <p role="alert">{error}</p>}
    {result && <div role="status">
      <p>Сторонний MCP: <code>{result.mcp.package}@{result.mcp.version}</code></p>
      <p>Транспорт: {result.mcp.transport}. Выполнен <code>tools/call → {result.mcp.tool}</code>, файл: <code>{result.mcp.file}</code>.</p>
      <p>Получено ссылок на учебные планы: <strong>{result.items.length}</strong>.</p>
      <details>
        <summary>Посмотреть полученные данные</summary>
        <ul className={styles.programs}>
          {result.items.map(({ id, university, program, url }) => <li key={id}>
            <strong>{university}</strong>
            <p>{program}</p>
            <a className="button-secondary" href={url} target="_blank" rel="noreferrer">Источник плана ↗</a>
          </li>)}
        </ul>
      </details>
      <p><Link className="button-secondary" href="/sources">Открыть источники</Link></p>
    </div>}
  </section>;
}
