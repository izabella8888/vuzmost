import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "../../src/app/api/comparisons/assistant/route";
import type { ComparisonResponse, Course } from "../../src/contracts/schemas";
import { addReportContext } from "../../src/server/report-context";

vi.mock("server-only", () => ({}));

const credentials = "test-credential";
const target: Course = {
  id: "b-linear-algebra", programId: "program-b", name: "Линейная алгебра",
  semester: 2, hours: 144, topics: ["Матрицы", "Системы линейных уравнений", "Собственные значения"], outcomes: [],
};
const completed = {
  kind: "catalog" as const, id: "a-linear-algebra", name: "Линейная алгебра",
  hours: 108, topics: ["Матрицы", "Системы линейных уравнений", "Линейные преобразования"],
};
const report: ComparisonResponse = {
  mode: "local",
  rows: [{
    target, match: completed, category: "review_required",
    explanations: ["Часть тем совпала."], warnings: ["Разница — 36 часов."],
  }],
  summary: { total: 1, review_required: 1, possible_match: 0, not_found: 0 },
};

function question(context: string, text = "Почему линейная алгебра требует проверки?") {
  return POST(new Request("http://localhost/api/comparisons/assistant", {
    method: "POST", body: JSON.stringify({ context, question: text }),
  }));
}

function call(name: string, courseId: string) {
  return Response.json({ choices: [{ finish_reason: "function_call", message: {
    content: "", functions_state_id: "state-id", function_call: { name, arguments: { courseId } },
  } }] });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("Агент отчёта", () => {
  it("выполняет две функции, передаёт GigaChat сведения из отчёта и показывает расчётную разницу", async () => {
    vi.stubEnv("GIGACHAT_CREDENTIALS", credentials);
    const context = addReportContext(report, [target], [completed], credentials).assistantContext!;
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(Response.json({ access_token: "test-token" }))
      .mockResolvedValueOnce(call("get_report_row", target.id))
      .mockResolvedValueOnce(call("get_course_topics", target.id))
      .mockResolvedValueOnce(Response.json({ choices: [{ finish_reason: "stop", message: { content: "topics" } }] }));
    vi.stubGlobal("fetch", fetchMock);

    const response = await question(context);
    expect(response.status).toBe(200);
    const result = await response.json();
    expect(result).toMatchObject({
      tools: ["get_report_row", "get_course_topics"],
      mcp: { server: "vuzmost-report", transport: "in-memory", calls: [
        { name: "get_report_row", courseId: target.id },
        { name: "get_course_topics", courseId: target.id },
      ] },
      facts: [{ name: target.name, category: "review_required", missingHours: 36, completedHours: 108, targetHours: 144 }],
    });
    expect(result.answer).toContain("Линейная алгебра. Часть тем совпала. Разница — 36 часов.");
    expect(result.answer).toContain("Собственные значения");
    expect(result.answer).toContain("Вопрос для учебного отдела\nКакие темы и документы стоит уточнить");
    const sent = JSON.parse(fetchMock.mock.calls[3][1].body);
    expect(sent.function_call).toBe("none");
    expect(sent.messages).toContainEqual(expect.objectContaining({ role: "assistant", functions_state_id: "state-id" }));
    const topics = sent.messages.find((message: { name?: string }) => message.name === "get_course_topics");
    expect(JSON.parse(topics.content)).toMatchObject({ targetTopics: target.topics, completedTopics: completed.topics });
  });

  it("пресекает запрос дисциплины вне отчёта", async () => {
    vi.stubEnv("GIGACHAT_CREDENTIALS", credentials);
    const context = addReportContext(report, [target], [completed], credentials).assistantContext!;
    const fetchMock = vi.fn().mockResolvedValueOnce(Response.json({ access_token: "test-token" }))
      .mockResolvedValueOnce(call("get_report_row", "other-course"));
    vi.stubGlobal("fetch", fetchMock);
    const response = await question(context, "Методология научного познания");
    expect(await response.json()).toMatchObject({
      answer: expect.stringContaining("«Линейная алгебра»"), tools: [], facts: [],
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("читает строку через MCP по короткому названию, если модель не вызвала функцию", async () => {
    vi.stubEnv("GIGACHAT_CREDENTIALS", credentials);
    const combined = { ...target, name: "Линейная алгебра и аналитическая геометрия" };
    const combinedReport = { ...report, rows: [{ ...report.rows[0], target: combined, match: null }] };
    const context = addReportContext(combinedReport, [combined], [], credentials).assistantContext!;
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(Response.json({ access_token: "test-token" }))
      .mockResolvedValueOnce(Response.json({ choices: [{ finish_reason: "stop", message: { content: "" } }] })));

    const response = await question(context, "линейная алгебра");
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      answer: expect.stringContaining(combined.name),
      facts: [{ name: combined.name }],
      mcp: { calls: [{ name: "get_report_row", courseId: combined.id }] },
    });
  });

  it("отклоняет подделанный и просроченный отчёт до обращения к модели", async () => {
    vi.useFakeTimers();
    vi.stubEnv("GIGACHAT_CREDENTIALS", credentials);
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const context = addReportContext(report, [target], [completed], credentials).assistantContext!;
    expect((await question(`x${context}`)).status).toBe(400);
    vi.advanceTimersByTime(30 * 60 * 1_000);
    expect((await question(context)).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("возвращает сообщение для повтора, если провайдер недоступен", async () => {
    vi.stubEnv("GIGACHAT_CREDENTIALS", credentials);
    const context = addReportContext(report, [target], [completed], credentials).assistantContext!;
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("connection failed")));
    const response = await question(context);
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ error: { message: expect.stringContaining("Помощник сейчас недоступен") } });
  });
});
