import { afterEach, describe, expect, it, vi } from "vitest";
import { catalogApi } from "../../src/lib/api-client";
import { catalogExamples } from "../../src/contracts/examples";
import type { ComparisonRequest } from "../../src/contracts/schemas";

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe("Клиент каталога", () => {
  it("загружает и проверяет список вузов без кэширования", async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json(catalogExamples.universities));
    vi.stubGlobal("fetch", fetch);
    expect(await catalogApi.universities()).toEqual(catalogExamples.universities);
    expect(fetch).toHaveBeenCalledWith("/api/universities", expect.objectContaining({ cache: "no-store" }));
  });

  it("передаёт universityId и сигнал отмены", async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json({ items: [] }));
    vi.stubGlobal("fetch", fetch);
    const controller = new AbortController();
    await catalogApi.programs("uni-a", controller.signal);
    expect(fetch).toHaveBeenCalledWith("/api/programs?universityId=uni-a", expect.objectContaining({ signal: expect.any(AbortSignal) }));
  });

  it("принимает согласованный ответ {program, courses}", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(catalogExamples.details)));
    expect(await catalogApi.program("program-a")).toEqual(catalogExamples.details);
  });

  it("не подменяет ответ старого формата успешным результатом", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ data: catalogExamples.details })));
    await expect(catalogApi.program("program-a")).rejects.toThrow("Формат данных сервера");
  });

  it("показывает согласованную ошибку API", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ error: { code: "DATABASE_UNAVAILABLE", message: "База данных недоступна." } }, { status: 503 })));
    await expect(catalogApi.universities()).rejects.toThrow("База данных недоступна.");
  });

  it("объясняет HTML-ответ 404 без вывода страницы ошибки пользователю", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("<html>Not found</html>", { status: 404 })));
    await expect(catalogApi.universities()).rejects.toThrow("Каталог пока недоступен");
  });

  it("обрабатывает недоступную сеть", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    await expect(catalogApi.universities()).rejects.toThrow("Не удалось связаться с сервером");
  });

  it("сохраняет отмену запроса для защиты от устаревших ответов", async () => {
    const controller = new AbortController();
    controller.abort();
    const abort = new DOMException("Aborted", "AbortError");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(abort));
    await expect(catalogApi.universities(controller.signal)).rejects.toBe(abort);
  });
});

describe("Клиент сравнения", () => {
  const payload: ComparisonRequest = { sourceProgramId: "program-a", targetProgramId: "program-b", targetSemester: 1, mode: "local", completedCourses: [] };
  it("отправляет JSON через POST, проверяет ответ и передаёт отмену", async () => {
    const response = { mode: "local", rows: [], summary: { total: 0, possible_match: 0, review_required: 0, not_found: 0 } };
    const fetch = vi.fn().mockResolvedValue(Response.json(response));
    vi.stubGlobal("fetch", fetch);
    const controller = new AbortController();
    expect(await catalogApi.compare(payload, controller.signal)).toEqual(response);
    expect(fetch).toHaveBeenCalledWith("/api/comparisons", expect.objectContaining({ method: "POST", body: JSON.stringify(payload), signal: expect.any(AbortSignal), headers: expect.objectContaining({ "Content-Type": "application/json" }) }));
  });
  it("не принимает неполный результат за успешное сравнение", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ mode: "local", rows: [] })));
    await expect(catalogApi.compare(payload)).rejects.toThrow("Формат данных сервера");
  });
  it("передаёт ошибку сравнения без выдуманного результата", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ error: { code: "DATABASE_UNAVAILABLE", message: "База данных недоступна." } }, { status: 503 })));
    await expect(catalogApi.compare(payload)).rejects.toThrow("База данных недоступна.");
  });

  it.each([
    { phase: "headers", mode: "local", seconds: 15 },
    { phase: "body", mode: "local", seconds: 15 },
    { phase: "headers", mode: "hybrid", seconds: 45 },
    { phase: "body", mode: "hybrid", seconds: 45 },
  ] as const)("ограничивает ожидание $phase для $mode до $seconds секунд и допускает повтор", async ({ phase, mode, seconds }) => {
    vi.useFakeTimers();
    const fetch = vi.fn((_path: string, options: RequestInit) => {
      const signal = options.signal!;
      const pending = new Promise<never>((_, reject) => signal.addEventListener("abort", () => reject(signal.reason), { once: true }));
      return phase === "headers" ? pending : Promise.resolve({ ok: true, status: 200, json: () => pending });
    });
    vi.stubGlobal("fetch", fetch);
    const request = { ...payload, mode };
    const assertion = expect(catalogApi.compare(request)).rejects.toThrow(`Сервер не ответил за ${seconds} секунд`);
    await vi.advanceTimersByTimeAsync(seconds * 1_000 - 1);
    expect(fetch.mock.calls[0][1].signal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await assertion;
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ mode: "local", rows: [], summary: { total: 0, possible_match: 0, review_required: 0, not_found: 0 } })));
    expect((await catalogApi.compare(request)).rows).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("передаёт отмену пользователя в fetch и очищает таймер", async () => {
    vi.useFakeTimers();
    let actualSignal: AbortSignal | undefined;
    vi.stubGlobal("fetch", vi.fn((_path: string, options: RequestInit) => {
      actualSignal = options.signal!;
      return new Promise((_, reject) => actualSignal!.addEventListener("abort", () => reject(actualSignal!.reason), { once: true }));
    }));
    const controller = new AbortController();
    const assertion = expect(catalogApi.compare(payload, controller.signal)).rejects.toMatchObject({ name: "AbortError" });
    controller.abort();
    await assertion;
    expect(actualSignal?.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });
});
