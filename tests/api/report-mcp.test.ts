import { describe, expect, it, vi } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createReportMcpServer, openReportMcp } from "../../src/server/report-mcp";
import type { ReportRow } from "../../src/server/report-context";

vi.mock("server-only", () => ({}));

const row: ReportRow = {
  target: { id: "b-linear-algebra", name: "Линейная алгебра", semester: 2, hours: 144 },
  match: { kind: "catalog", id: "a-linear-algebra", name: "Линейная алгебра", hours: 108 },
  category: "review_required", explanations: ["Совпала часть тем."], warnings: ["Разница 36 часов."],
  targetTopics: ["Матрицы", "Собственные значения"], completedTopics: ["Матрицы"],
};

describe("Собственный MCP отчёта", () => {
  it("согласует MCP, публикует инструменты и действительно читает часы/темы через tools/call", async () => {
    const mcp = await openReportMcp([row], new AbortController().signal);
    try {
      expect(mcp.functions.map((tool) => tool.name)).toEqual(["get_report_row", "get_course_topics"]);
      expect(await mcp.call("get_report_row", row.target.id)).toMatchObject({ missingHours: 36, targetHours: 144, completedHours: 108 });
      const topics = await mcp.call("get_course_topics", row.target.id);
      expect(topics.targetTopics).toEqual(row.targetTopics);
      expect(topics.completedTopics).toEqual(row.completedTopics);
      expect(mcp.trace().calls).toEqual([
        { name: "get_report_row", courseId: row.target.id },
        { name: "get_course_topics", courseId: row.target.id },
      ]);
    } finally { await mcp.close(); }
  });

  it("отклоняет чужой ID, лишние аргументы и неизвестный инструмент на стороне MCP-сервера", async () => {
    const server = createReportMcpServer([row]);
    const client = new Client({ name: "test-client", version: "1.0.0" });
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await server.connect(serverSide);
    await client.connect(clientSide);
    try {
      // No listTools here: exercise the server rather than client-side schema validation.
      const unknown = await client.callTool({ name: "get_report_row", arguments: { courseId: "other-course" } });
      const extra = await client.callTool({ name: "get_report_row", arguments: { courseId: row.target.id, report: "forged" } });
      const tool = await client.callTool({ name: "delete_report", arguments: {} });
      expect(unknown.isError).toBe(true);
      expect(extra.isError).toBe(true);
      expect(tool.isError).toBe(true);
    } finally { await client.close(); await server.close(); }
  });

  it("изолирует отчёты двух соединений и не заменяет неизвестные часы нулём", async () => {
    const first = await openReportMcp([row], new AbortController().signal);
    const second = await openReportMcp([{ ...row, match: { ...row.match!, hours: null } }], new AbortController().signal);
    try {
      expect((await first.call("get_report_row", row.target.id)).missingHours).toBe(36);
      expect(await second.call("get_report_row", row.target.id)).toMatchObject({ completedHours: null, missingHours: null });
    } finally { await first.close(); await second.close(); }
  });

  it("не открывает соединение для уже отменённого запроса", async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(openReportMcp([row], controller.signal)).rejects.toThrow();
  });
});
