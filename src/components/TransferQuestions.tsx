"use client";

import { useState } from "react";
import type { ComparisonResponse } from "@/contracts/schemas";
import styles from "./ComparisonForm.module.css";

type Row = ComparisonResponse["rows"][number];

export default function TransferQuestions({ missing, review }: { missing: Row[]; review: Row[] }) {
  const [copyStatus, setCopyStatus] = useState("");
  const missingExample = missing[0]?.target.name;
  const reviewExample = review.find((row) => row.match) ?? review[0];
  const questions = [
    "Куда и до какой даты подать заявление на перевод? Есть ли места на нужном курсе?",
    "Какие документы нужны для перезачёта? Достаточно ли справки о периоде обучения или нужны рабочие программы дисциплин?",
    ...(missingExample ? [
      `Нужно ли досдавать «${missingExample}»? Когда и в какой форме закрывают академическую разницу?`,
    ] : []),
    ...(reviewExample ? [
      reviewExample.match?.name && reviewExample.match.name !== reviewExample.target.name
        ? `Можно ли зачесть «${reviewExample.target.name}» на основании «${reviewExample.match.name}»? Что приложить для проверки?`
        : `Можно ли перезачесть «${reviewExample.target.name}»? Какие требования к содержанию и объёму?`,
    ] : []),
  ];

  async function copyQuestions() {
    try {
      await navigator.clipboard.writeText(questions.map((question, index) => `${index + 1}. ${question}`).join("\n"));
      setCopyStatus("Вопросы скопированы.");
    } catch {
      setCopyStatus("Не удалось скопировать автоматически. Выделите текст вопросов и скопируйте его.");
    }
  }

  return <section className={styles.transferQuestions} aria-labelledby="transfer-questions">
    <h3 id="transfer-questions">Что спросить в приёмной комиссии или учебном отделе</h3>
    <ol>{questions.map((question) => <li key={question}>{question}</li>)}</ol>
    <div className={styles.reportActions}>
      <button type="button" className={styles.secondary} onClick={copyQuestions}>Скопировать вопросы</button>
      <span role="status">{copyStatus}</span>
    </div>
  </section>;
}
