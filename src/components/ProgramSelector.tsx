"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { Program, ProgramDetails, University } from "@/contracts/schemas";
import { catalogApi } from "@/lib/api-client";
import InterfaceIcon from "./InterfaceIcon";
import styles from "./ProgramSelector.module.css";

type LoadState<T> =
  | { status: "idle" | "loading"; data?: never; message?: never }
  | { status: "ready"; data: T; message?: never }
  | { status: "error"; message: string; data?: never };

type Props = {
  id: "source" | "target";
  title: string;
  description: string;
  universities: University[];
  initialUniversityId?: string;
  catalogStatus: "loading" | "ready" | "error";
  onChange: (details: ProgramDetails | null) => void;
};

const levels: Record<Program["level"], string> = {
  bachelor: "Бакалавриат", specialist: "Специалитет", master: "Магистратура",
};

export default function ProgramSelector({ id, title, description, universities, catalogStatus, onChange, initialUniversityId = "" }: Props) {
  const [universityId, setUniversityId] = useState(initialUniversityId);
  const [programId, setProgramId] = useState("");
  const [programs, setPrograms] = useState<LoadState<Program[]>>({ status: initialUniversityId ? "loading" : "idle" });
  const [details, setDetails] = useState<LoadState<ProgramDetails>>({ status: "idle" });
  const [programsAttempt, setProgramsAttempt] = useState(0);
  const [detailsAttempt, setDetailsAttempt] = useState(0);
  const programsRequest = useRef<AbortController | null>(null);
  const detailsRequest = useRef<AbortController | null>(null);
  const selectedProgram = programs.data?.find((program) => program.id === programId);
  const selectedUniversity = universities.find((university) => university.id === universityId);

  useEffect(() => {
    if (!universityId || catalogStatus !== "ready") return;
    const controller = new AbortController();
    programsRequest.current = controller;
    catalogApi.programs(universityId, controller.signal).then((response) => {
      if (controller.signal.aborted) return;
      if (response.items.some((program) => program.universityId !== universityId)) {
        throw new Error("Сервер вернул программы другого вуза. Повторите запрос.");
      }
      setPrograms({ status: "ready", data: response.items });
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) setPrograms({ status: "error", message: error instanceof Error ? error.message : "Не удалось загрузить программы." });
    });
    return () => controller.abort();
  }, [universityId, programsAttempt, catalogStatus]);

  useEffect(() => {
    if (!programId || catalogStatus !== "ready") return;
    const controller = new AbortController();
    detailsRequest.current = controller;
    catalogApi.program(programId, controller.signal).then((response) => {
      if (controller.signal.aborted) return;
      if (response.program.id !== programId || response.program.universityId !== universityId) {
        throw new Error("Сервер вернул другую программу. Повторите запрос.");
      }
      setDetails({ status: "ready", data: response });
      onChange(response);
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) setDetails({ status: "error", message: error instanceof Error ? error.message : "Не удалось загрузить дисциплины." });
    });
    return () => controller.abort();
  }, [programId, universityId, detailsAttempt, catalogStatus, onChange]);

  function selectUniversity(value: string) {
    if (value === universityId) return;
    programsRequest.current?.abort();
    detailsRequest.current?.abort();
    onChange(null);
    setUniversityId(value);
    setProgramId("");
    setPrograms({ status: value ? "loading" : "idle" });
    setProgramsAttempt((attempt) => attempt + 1);
    setDetails({ status: "idle" });
  }

  function selectProgram(value: string) {
    if (value === programId) return;
    detailsRequest.current?.abort();
    onChange(null);
    setProgramId(value);
    setDetails({ status: value ? "loading" : "idle" });
    setDetailsAttempt((attempt) => attempt + 1);
  }

  return (
    <section className={styles.card} aria-labelledby={`${id}-title`} data-side={id}>
      <span className={styles.illustration} aria-hidden="true"><InterfaceIcon name={id === "source" ? "university" : "graduation"} /></span>
      <span className={styles.step}>{id === "source" ? "01 · Сейчас" : "02 · После перевода"}</span>
      <h3 id={`${id}-title`}>{title}</h3>
      <p className={styles.description}>{description}</p>
      <label className={styles.label} htmlFor={`${id}-university`}>Университет</label>
      <select id={`${id}-university`} value={universityId} onChange={(event) => selectUniversity(event.target.value)} disabled={catalogStatus !== "ready" || universities.length === 0}>
        <option value="">Выберите университет</option>
        {universities.map((university) => <option key={university.id} value={university.id}>{university.name}</option>)}
      </select>
      {selectedUniversity && <p className={styles.fullUniversity}>{selectedUniversity.name}</p>}
      <label className={styles.label} htmlFor={`${id}-program`}>Образовательная программа</label>
      <select id={`${id}-program`} value={programId} disabled={catalogStatus !== "ready" || programs.status !== "ready" || programs.data.length === 0}
        onChange={(event) => selectProgram(event.target.value)}>
        <option value="">Выберите программу</option>
        {programs.status === "ready" && programs.data.map((program) => <option key={program.id} value={program.id}>{program.code} · {program.name} · {program.curriculumYear}{program.dataKind === "official" ? ` · сем. 1–${program.maxSemester}` : ""}</option>)}
      </select>
      {selectedProgram && <p className={styles.fullProgram}>{selectedProgram.name}</p>}

      {!universityId && <p className={styles.hint}>Сначала выберите университет.</p>}
      {universityId && catalogStatus === "ready" && <div aria-live="polite" aria-atomic="true">
        {programs.status === "loading" && <p role="status">Загружаем программы…</p>}
        {programs.status === "ready" && programs.data.length === 0 && <p>Для этого вуза программы пока не добавлены.</p>}
        {programs.status === "error" && <div className={styles.error} role="alert"><p>{programs.message}</p><button type="button" onClick={() => { setPrograms({ status: "loading" }); setProgramsAttempt((value) => value + 1); }}>Повторить загрузку программ</button></div>}
      </div>}

      {programId && catalogStatus === "ready" && <div className={styles.details} aria-live="polite">
        {details.status === "loading" && <p role="status">Загружаем дисциплины…</p>}
        {details.status === "error" && <div className={styles.error} role="alert"><p>{details.message}</p><button type="button" onClick={() => { setDetails({ status: "loading" }); setDetailsAttempt((value) => value + 1); }}>Повторить загрузку дисциплин</button></div>}
        {details.status === "ready" && <>
          <p className={styles.meta}>{levels[details.data.program.level]} · План {details.data.program.curriculumYear} года</p>
          {details.data.program.dataKind === "demo" && <p className={styles.demo}>Демонстрационный учебный план. Не является официальным документом вуза.</p>}
          {details.data.program.dataKind === "official" && <p className={styles.meta}>Официальный план · семестры 1–{details.data.program.maxSemester}</p>}
          <Link className="button-secondary" href={`/programs/${details.data.program.id}`} target="_blank" rel="noopener">Дисциплины ({details.data.courses.length}) ↗</Link>
        </>}
      </div>}
    </section>
  );
}
