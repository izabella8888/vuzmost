import { afterEach, describe, expect, it, vi } from "vitest";
import { catalogApi } from "../../src/lib/api-client";
import { catalogExamples } from "../../src/contracts/examples";

afterEach(() => vi.unstubAllGlobals());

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
    expect(fetch).toHaveBeenCalledWith("/api/programs?universityId=uni-a", expect.objectContaining({ signal: controller.signal }));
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
