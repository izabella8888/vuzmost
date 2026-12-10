import { describe, expect, it, vi } from "vitest";
import { join } from "node:path";
import { openSourceMcp, readSourceRegistry } from "../../src/server/source-mcp";
import { GET } from "../../src/app/api/sources/route";
import { sourceRegistrySchema } from "../../src/contracts/source-schemas";
import official from "../../data/official-catalog.json";
import { moscowUniversityIds } from "../../src/server/moscow-catalog";

vi.mock("server-only", () => ({}));

describe("Сторонний Filesystem MCP", () => {
  it("запускает настоящий сервер и читает справочник через MCP без модели", async () => {
    const result = await readSourceRegistry(new AbortController().signal);
    const moscowIds = new Set<string>(moscowUniversityIds);
    const catalogUrls = official.filter(({ program }) =>
      moscowIds.has(program.universityId) && program.sourceUrl)
      .map(({ program }) => [program.id, program.sourceUrl]);
    expect(result.items.map(({ id, url }) => [id, url])).toEqual(catalogUrls);
    expect(result.items.some(({ university }) => university.includes("Московский авиационный"))).toBe(true);
    expect(result.mcp).toEqual({ package: "@modelcontextprotocol/server-filesystem", version: "2.4.0", transport: "stdio", tool: "read_text_file", file: "registry.json" });
  }, 15_000);

  it("не публикует запись и отклоняет чтение за пределами разрешённой папки", async () => {
    const connection = await openSourceMcp(new AbortController().signal);
    try {
      expect(connection.tools.some((tool) => tool.name === "read_text_file")).toBe(true);
      expect(connection.tools.some((tool) => ["write_file", "edit_file", "move_file", "create_directory", "delete_file"].includes(tool.name))).toBe(false);
      const outside = await connection.client.callTool({ name: "read_text_file", arguments: { path: join(process.cwd(), "package.json") } });
      expect(outside.isError).toBe(true);
    } finally { await connection.close(); }
  }, 15_000);

  it("не принимает произвольный путь от браузера и не запускается при отмене", async () => {
    const response = await GET(new Request("http://localhost:3000/api/sources?path=anything"));
    expect(response.status).toBe(400);
    const controller = new AbortController(); controller.abort();
    await expect(readSourceRegistry(controller.signal)).rejects.toThrow();
  });

  it("не разрешает небезопасные ссылки и ссылки с учётными данными", () => {
    const item = { id: "test", university: "Вуз", program: "Программа", url: "javascript:alert(1)" };
    expect(sourceRegistrySchema.safeParse({ items: [item] }).success).toBe(false);
    expect(sourceRegistrySchema.safeParse({ items: [{ ...item, url: "https://user@files.mai.ru/" }] }).success).toBe(false);
  });
});
