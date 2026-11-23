import { z } from "zod";
import {
  errorResponseSchema,
  programDetailsResponseSchema,
  programsResponseSchema,
  universitiesResponseSchema,
  comparisonResponseSchema,
  reportAnswerSchema,
  type ComparisonRequest,
  type ReportQuestion,
} from "@/contracts/schemas";

export class ApiClientError extends Error {
  constructor(message: string, public readonly status?: number) {
    super(message);
    this.name = "ApiClientError";
  }
}

async function request<T>(
  path: string,
  schema: z.ZodType<T>,
  signal?: AbortSignal,
  payload?: ComparisonRequest | ReportQuestion,
  prepareAssistant = false,
): Promise<T> {
  const operation = new AbortController();
  const cancel = () => operation.abort(signal?.reason);
  signal?.addEventListener("abort", cancel, { once: true });
  if (signal?.aborted) cancel();
  let timedOut = false;
  const timeoutSeconds = payload && ("question" in payload || payload.mode === "hybrid") ? 45 : 15;
  const timer = setTimeout(() => { timedOut = true; operation.abort(); }, timeoutSeconds * 1_000);
  try {
    const response = await fetch(path, {
      signal: operation.signal,
      cache: "no-store",
      headers: {
        Accept: "application/json",
        ...(payload ? { "Content-Type": "application/json" } : {}),
        ...(prepareAssistant ? { "X-Vuzmost-Assistant": "1" } : {}),
      },
      ...(payload ? { method: "POST", body: JSON.stringify(payload) } : {}),
    });
    let body: unknown;
    try {
      body = await response.json();
    } catch (error) {
      if (operation.signal.aborted) throw error;
      throw new ApiClientError(
        response.status === 404
          ? "Каталог пока недоступен. Серверные маршруты ещё не подключены или адрес не найден."
          : "Сервер вернул ответ, который не удалось прочитать. Повторите запрос.",
        response.status,
      );
    }
    operation.signal.throwIfAborted();
    if (!response.ok) {
      const error = errorResponseSchema.safeParse(body);
      throw new ApiClientError(
        error.success ? error.data.error.message : "Не удалось загрузить данные. Повторите запрос позже.",
        response.status,
      );
    }
    const result = schema.safeParse(body);
    if (!result.success) throw new ApiClientError("Формат данных сервера не соответствует контракту. Попробуйте обновить данные.");
    return result.data;
  } catch (error) {
    if (signal?.aborted) throw error;
    if (timedOut) throw new ApiClientError(`Сервер не ответил за ${timeoutSeconds} секунд. Повторите запрос.`);
    if (error instanceof ApiClientError) throw error;
    throw new ApiClientError("Не удалось связаться с сервером. Проверьте соединение и повторите запрос.");
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", cancel);
  }
}

export const catalogApi = {
  compare: (payload: ComparisonRequest, signal?: AbortSignal, prepareAssistant = false) =>
    request("/api/comparisons", comparisonResponseSchema, signal, payload, prepareAssistant),
  askAboutReport: (payload: ReportQuestion, signal?: AbortSignal) =>
    request("/api/comparisons/assistant", reportAnswerSchema, signal, payload),
  universities: (signal?: AbortSignal) => request("/api/universities", universitiesResponseSchema, signal),
  programs: (universityId: string, signal?: AbortSignal) => request(
    `/api/programs?${new URLSearchParams({ universityId })}`, programsResponseSchema, signal,
  ),
  program: (id: string, signal?: AbortSignal) => request(
    `/api/programs/${encodeURIComponent(id)}`, programDetailsResponseSchema, signal,
  ),
};
