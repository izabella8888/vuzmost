"use client";

import { useEffect, useRef, useState } from "react";
import type { ProgramDetails, University } from "@/contracts/schemas";
import { catalogApi } from "@/lib/api-client";
import ProgramSelector from "./ProgramSelector";
import ComparisonForm from "./ComparisonForm";
import styles from "./CatalogSelection.module.css";

type CatalogState =
  | { status: "loading" }
  | { status: "ready"; items: University[] }
  | { status: "error"; message: string };

export default function CatalogSelection({ initialTargetUniversityId }: { initialTargetUniversityId?: string }) {
  const [state, setState] = useState<CatalogState>({ status: "loading" });
  const [editing, setEditing] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [source, setSource] = useState<ProgramDetails | null>(null);
  const [target, setTarget] = useState<ProgramDetails | null>(null);
  const catalogHeading = useRef<HTMLHeadingElement>(null);
  const returningToCatalog = useRef(false);
  useEffect(() => {
    if (!editing && returningToCatalog.current) {
      catalogHeading.current?.focus();
      returningToCatalog.current = false;
    }
  }, [editing]);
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
  const targetPreset = universities.find((university) => university.id === initialTargetUniversityId)?.id;
  return (
    <>
    <section hidden={editing} className={styles.section} aria-labelledby="catalog-title">
      <div className={styles.heading}>
        <h2 id="catalog-title" tabIndex={-1} ref={catalogHeading}>Выберите программы для перевода</h2>
        <p>Сравните программы московских вузов. В начале списка — вузы по рейтингу RAEX-100 за 2026 год.</p>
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
        <ProgramSelector key={`source-${attempt}`} id="source" title="Где вы учитесь" description="Ваш текущий вуз и образовательная программа." universities={universities} catalogStatus={state.status} onChange={setSource} />
        <ProgramSelector key={`target-${attempt}-${targetPreset ?? ""}`} id="target" initialUniversityId={targetPreset} title="Куда хотите перевестись" description="Вуз и программа, которые вы рассматриваете." universities={universities} catalogStatus={state.status} onChange={setTarget} />
      </div>
      <p><button className="button-primary" type="button" disabled={!source || !target} onClick={() => {
        setEditing(true);
        window.scrollTo(0, 0);
      }}>Выбрать период →</button></p>
      {state.status === "ready" && universities.length > 0 && (!source || !target) &&
        <p className={styles.note}>Чтобы продолжить, выберите обе программы и дождитесь загрузки учебных планов.</p>}
    </section>
    {source && <div hidden={!editing}><ComparisonForm key={source.program.id} source={source} target={target} active={editing}
      onBack={() => { returningToCatalog.current = true; setEditing(false); window.scrollTo(0, 0); }}
      sourceUniversity={universities.find((item) => item.id === source.program.universityId)?.name ?? ""}
      targetUniversity={universities.find((item) => item.id === target?.program.universityId)?.name ?? ""} /></div>}
    </>
  );
}
