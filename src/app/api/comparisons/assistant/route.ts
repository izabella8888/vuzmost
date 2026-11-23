import { reportQuestionSchema, reportAnswerSchema } from "@/contracts/schemas";
import { catalogError, catalogJson } from "@/server/catalog";
import { answerReportQuestion } from "@/server/report-assistant";
import { readReportContext } from "@/server/report-context";

export async function POST(request: Request) {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return catalogError(400);
  }
  const parsed = reportQuestionSchema.safeParse(payload);
  if (!parsed.success) return catalogError(400);

  const credentials = process.env.GIGACHAT_CREDENTIALS?.trim();
  if (!credentials) return unavailable();
  const { question, context } = parsed.data;
  const rows = readReportContext(context, credentials);
  if (!rows) {
    return catalogJson({
      error: { code: "BAD_REQUEST", message: "Отчёт устарел. Выполните сравнение ещё раз." },
    }, 400);
  }

  try {
    const answer = await answerReportQuestion(question, rows, credentials, request.signal);
    return catalogJson(reportAnswerSchema.parse(answer));
  } catch {
    return unavailable();
  }
}

function unavailable() {
  return catalogJson({
    error: { code: "INTERNAL_ERROR", message: "Помощник сейчас недоступен. Попробуйте задать вопрос ещё раз." },
  }, 503);
}
