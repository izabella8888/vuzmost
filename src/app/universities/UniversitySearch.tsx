"use client";

import { useRef, useState, type ReactNode } from "react";
import styles from "./universities.module.css";

function normalize(value: string) {
  return value.toLocaleLowerCase("ru").replaceAll("ё", "е").replace(/[^\p{L}\p{N}]+/gu, "");
}

export default function UniversitySearch({ entries }: {
  entries: { id: string; terms: string[]; card: ReactNode }[];
}) {
  const [query, setQuery] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const term = normalize(query);
  const matches = entries.filter(({ terms }) => terms.some((name) => normalize(name).includes(term)));

  return <>
    <div className={styles.search}>
      <label htmlFor="university-search">Поиск по вузам</label>
      <input ref={input} id="university-search" type="search" value={query} onChange={(event) => setQuery(event.target.value)}
        placeholder="Например, МАИ или Бауманка" aria-controls="university-results" />
      {query && <button type="button" onClick={() => { setQuery(""); input.current?.focus(); }}>Очистить</button>}
    </div>
    <p className={styles.searchStatus} role="status">{term && (matches.length
      ? `Найдено вузов: ${matches.length}`
      : "Вузы не найдены. Проверьте название или попробуйте аббревиатуру.")}</p>
    <section id="university-results" className={styles.grid} aria-label="Факты о вузах из каталога">
      {matches.map(({ id, card }) => <div key={id}>{card}</div>)}
    </section>
  </>;
}
