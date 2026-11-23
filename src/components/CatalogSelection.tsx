"use client";

import { useEffect, useState } from "react";
import type { ProgramDetails, University } from "@/contracts/schemas";
import { catalogApi } from "@/lib/api-client";
import ProgramSelector from "./ProgramSelector";
import ComparisonForm from "./ComparisonForm";
import styles from "./CatalogSelection.module.css";

type CatalogState =
  | { status: "loading" }
  | { status: "ready"; items: University[] }
  | { status: "error"; message: string };

export default function CatalogSelection() {
  const [state, setState] = useState<CatalogState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [source, setSource] = useState<ProgramDetails | null>(null);
  const [target, setTarget] = useState<ProgramDetails | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    catalogApi.universities(controller.signal).then((response) => {
      if (!controller.signal.aborted) setState({ status: "ready", items: response.items });
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) setState({ status: "error", message: error instanceof Error ? error.message : "Не удалось загрузить каталог." });
    });
    return () => controller.abort();
  }, [attempt]);

  const universities = state.status === "ready" ? state.items : [];
  return (
    <section className={styles.section} aria-labelledby="catalog-title">
      <div className={styles.heading}>
        <h2 id="catalog-title">Выберите программы для перевода</h2>
        <p>Выберите две программы, отметьте пройденные предметы и получите предварительную оценку.</p>
      </div>
      <div aria-live="polite">
        {state.status === "loading" && <p role="status" className={styles.notice}>Загружаем каталог университетов…</p>}
        {state.status === "ready" && universities.length === 0 && <p className={styles.notice}>В каталоге пока нет университетов. Учебные планы ещё не добавлены.</p>}
      </div>
      {state.status === "error" && <div className={styles.error} role="alert">
        <strong>Не удалось загрузить каталог</strong>
        <p>{state.message}</p>
        <button type="button" onClick={() => { setSource(null); setTarget(null); setState({ status: "loading" }); setAttempt((value) => value + 1); }}>Повторить загрузку каталога</button>
      </div>}
      <div className={styles.grid}>
        <ProgramSelector key={`source-${attempt}`} id="source" title="Откуда переводитесь" description="Ваш текущий вуз и образовательная программа." universities={universities} catalogStatus={state.status} onChange={setSource} />
        <ProgramSelector key={`target-${attempt}`} id="target" title="Куда хотите перевестись" description="Вуз и программа, которые вы рассматриваете." universities={universities} catalogStatus={state.status} onChange={setTarget} />
      </div>
      {source ? <ComparisonForm key={source.program.id} source={source} target={target} sourceUniversity={universities.find((item) => item.id === source.program.universityId)?.name ?? ""} targetUniversity={universities.find((item) => item.id === target?.program.universityId)?.name ?? ""} /> : <p className={styles.note}>Для отметки пройденных дисциплин выберите текущую программу.</p>}
    </section>
  );
}
