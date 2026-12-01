"use client";

import { useEffect, useRef, useState } from "react";
import { sourcesResponseSchema } from "@/contracts/source-schemas";
import type { z } from "zod";
import styles from "./SourceRegistry.module.css";

export default function SourceMcpCheck() {
  const [result, setResult] = useState<z.infer<typeof sourcesResponseSchema>["mcp"] | null>(null);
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
      if (!controller.signal.aborted) setResult(data.mcp);
    } catch {
      if (!controller.signal.aborted) setError("Не удалось проверить MCP. Попробуйте ещё раз.");
    } finally {
      active.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  return <details className={styles.mcp}>
    <summary>Проверка стороннего MCP</summary>
    <p>Проверка читает отдельный тестовый файл. Список учебных планов выше загружается из каталога ВузМоста.</p>
    <button type="button" onClick={load} disabled={busy}>{busy ? "Проверяем…" : result ? "Повторить проверку MCP" : "Проверить MCP"}</button>
    {busy && <p role="status">Читаем тестовый файл через MCP…</p>}
    {error && <p role="alert">{error}</p>}
    {result && <div role="status">
      <p>Сторонний MCP: <code>{result.package}@{result.version}</code></p>
      <p>Транспорт: {result.transport}. Выполнен <code>tools/call → {result.tool}</code>, файл: <code>{result.file}</code>.</p>
    </div>}
  </details>;
}
