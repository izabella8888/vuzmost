"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import type { ReportAnswer } from "@/contracts/schemas";
import { catalogApi } from "@/lib/api-client";
import styles from "./ComparisonForm.module.css";

const toolNames = {
  get_report_row: "Прочитал строку отчёта",
  get_course_topics: "Проверил темы дисциплин",
};
const categoryNames = {
  possible_match: "Возможное совпадение",
  review_required: "Требуется проверка",
  not_found: "Соответствие не найдено",
};

export default function ReportAssistant({ context, exampleCourse }: { context: string; exampleCourse?: string }) {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<ReportAnswer | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);

  async function ask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!question.trim() || active.current) return;

    const controller = new AbortController();
    active.current = controller;
    setLoading(true);
    setError("");
    setAnswer(null);
    try {
      const result = await catalogApi.askAboutReport({ context, question }, controller.signal);
      if (!controller.signal.aborted) setAnswer(result);
    } catch (reason) {
      if (!controller.signal.aborted) {
        setError(reason instanceof Error ? reason.message : "Не удалось получить ответ помощника.");
      }
    } finally {
      active.current = null;
      if (!controller.signal.aborted) setLoading(false);
    }
  }

  return <section className={styles.assistant} aria-labelledby="assistant-title">
    <h3 id="assistant-title">Спросить о результате</h3>
    <p className={styles.hint}>GigaChat получает вопрос и сведения из текущего отчёта для объяснения результата.</p>
    <form onSubmit={ask} className={styles.assistantForm}>
      <label htmlFor="assistant-question">Вопрос о дисциплине</label>
      <textarea id="assistant-question" rows={2} maxLength={500} value={question} disabled={loading}
        placeholder={exampleCourse ? `Что указано в отчёте по дисциплине «${exampleCourse}»?` : "Укажите название дисциплины из отчёта"}
        onChange={(event) => setQuestion(event.target.value)} />
      <button className={styles.primary} disabled={!question.trim() || loading}>
        {loading ? "Готовим ответ…" : "Спросить помощника"}
      </button>
    </form>
    {loading && <p role="status">Помощник изучает отчёт…</p>}
    {error && <p className={styles.error} role="alert">{error}</p>}
    {answer && <div className={styles.assistantAnswer} aria-live="polite">
      <p>{answer.answer}</p>
      {answer.facts.length > 0 && <ul aria-label="Данные из отчёта">
        {answer.facts.map((fact, index) => <li key={index}>
          <strong>{fact.name}</strong> · {categoryNames[fact.category]}. {fact.missingHours !== null && fact.missingHours > 0
            ? `Разница — ${fact.missingHours} акад. ч.`
            : `Часы в пройденной дисциплине — ${fact.completedHours ?? "не указаны"}. В принимающей — ${fact.targetHours ?? "не указаны"}.`}
        </li>)}
      </ul>}
      {answer.tools.length > 0 && <details>
        <summary>Что проверил помощник</summary>
        {answer.mcp && <p>Инструменты вызваны через MCP · {answer.mcp.server}. Локальное соединение внутри приложения.</p>}
        <ol>{answer.tools.map((tool, index) => <li key={index}>{toolNames[tool]}</li>)}</ol>
        {answer.mcp && <ul aria-label="Вызовы MCP">{answer.mcp.calls.map((call, index) =>
          <li key={index}><code>tools/call → {call.name}</code> · {call.courseId}</li>)}
        </ul>}
      </details>}
    </div>}
  </section>;
}
