import { z } from "zod";
import {
  errorResponseSchema,
  programDetailsResponseSchema,
  programsResponseSchema,
  universitiesResponseSchema,
  comparisonResponseSchema,
  type ComparisonRequest,
} from "@/contracts/schemas";

export class ApiClientError extends Error {
  constructor(message: string, public readonly status?: number) {
    super(message);
    this.name = "ApiClientError";
  }
}

async function request<T>(path: string, schema: z.ZodType<T>, signal?: AbortSignal, payload?: ComparisonRequest): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, { signal, cache: "no-store", headers: { Accept: "application/json", ...(payload ? { "Content-Type": "application/json" } : {}) }, ...(payload ? { method: "POST", body: JSON.stringify(payload) } : {}) });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ApiClientError("Не удалось связаться с сервером. Проверьте соединение и повторите запрос.");
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new ApiClientError(
      response.status === 404
        ? "Каталог пока недоступен. Серверные маршруты ещё не подключены или адрес не найден."
        : "Сервер вернул ответ, который не удалось прочитать. Повторите запрос.",
      response.status,
    );
  }
  if (!response.ok) {
    const error = errorResponseSchema.safeParse(body);
    throw new ApiClientError(
      error.success ? error.data.error.message : "Не удалось загрузить данные. Повторите запрос позже.",
      response.status,
    );
  }
  const result = schema.safeParse(body);
  if (!result.success) throw new ApiClientError("Формат данных сервера не соответствует каталогу. Попробуйте обновить данные.");
  return result.data;
}

export const catalogApi = {
  compare: (payload: ComparisonRequest, signal?: AbortSignal) => request("/api/comparisons", comparisonResponseSchema, signal, payload),
  universities: (signal?: AbortSignal) => request("/api/universities", universitiesResponseSchema, signal),
  programs: (universityId: string, signal?: AbortSignal) => request(
    `/api/programs?${new URLSearchParams({ universityId })}`, programsResponseSchema, signal,
  ),
  program: (id: string, signal?: AbortSignal) => request(
    `/api/programs/${encodeURIComponent(id)}`, programDetailsResponseSchema, signal,
  ),
};
