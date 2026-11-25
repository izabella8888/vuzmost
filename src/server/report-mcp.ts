import "server-only";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { z } from "zod";
import { reportAnswerSchema } from "@/contracts/schemas";
import type { ReportRow } from "./report-context";

export const reportToolNameSchema = z.enum(["get_report_row", "get_course_topics"]);
export type ReportToolName = z.infer<typeof reportToolNameSchema>;
export const reportFactSchema = reportAnswerSchema.shape.facts.element;
const toolDataSchema = reportFactSchema.extend({
  explanations: z.array(z.string()),
  warnings: z.array(z.string()),
  completedCourse: z.string().nullable(),
  targetTopics: z.array(z.string()).optional(),
  completedTopics: z.array(z.string()).optional(),
}).strict();
export type ReportToolData = z.infer<typeof toolDataSchema>;

/** One MCP server per question. Rows have already passed the report signature check. */
export function createReportMcpServer(rows: ReportRow[]) {
  if (!rows.length) throw new Error("Отчёт пуст.");
  const byId = new Map(rows.map((row) => [row.target.id, row]));
  const server = new McpServer({ name: "vuzmost-report", version: "1.0.0" });
  const inputSchema = z.object({
    courseId: z.enum([...byId.keys()] as [string, ...string[]]).describe("ID целевой дисциплины из текущего отчёта"),
  }).strict();
  const descriptions: Record<ReportToolName, string> = {
    get_report_row: "Возвращает статус, часы, пояснения и предупреждения для дисциплины из текущего отчёта.",
    get_course_topics: "Возвращает темы принимающей дисциплины и назначенного ей пройденного предмета.",
  };
  for (const name of reportToolNameSchema.options) {
    server.registerTool(name, {
      description: descriptions[name], inputSchema, outputSchema: toolDataSchema,
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    }, ({ courseId }) => {
      const row = byId.get(courseId);
      if (!row) return { isError: true, content: [{ type: "text", text: "Дисциплина отсутствует в отчёте." }] };
      const targetHours = row.target.hours;
      const completedHours = row.match?.hours ?? null;
      const data: ReportToolData = {
        name: row.target.name, category: row.category, targetHours, completedHours,
        missingHours: targetHours === null || completedHours === null ? null : Math.max(0, targetHours - completedHours),
        completedCourse: row.match?.name ?? null,
        explanations: row.explanations, warnings: row.warnings,
        ...(name === "get_course_topics" ? { targetTopics: row.targetTopics, completedTopics: row.completedTopics } : {}),
      };
      return { structuredContent: data, content: [{ type: "text", text: JSON.stringify(data) }] };
    });
  }
  return server;
}

/** Real MCP initialization, tools/list and tools/call over a linked in-memory transport. */
export async function openReportMcp(rows: ReportRow[], signal: AbortSignal) {
  signal.throwIfAborted();
  const server = createReportMcpServer(rows);
  const client = new Client({ name: "vuzmost-assistant", version: "1.0.0" });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const close = async () => { await Promise.allSettled([client.close(), server.close()]); };
  const calls: { name: ReportToolName; courseId: string }[] = [];
  try {
    await server.connect(serverTransport);
    await client.connect(clientTransport, { signal, timeout: 5_000 });
    const { tools } = await client.listTools({}, { signal, timeout: 5_000 });
    const functions = tools.map((tool) => ({
      name: reportToolNameSchema.parse(tool.name), description: tool.description, parameters: tool.inputSchema,
    }));
    return {
      functions,
      async call(name: ReportToolName, courseId: string) {
        signal.throwIfAborted();
        const result = await client.callTool({ name, arguments: { courseId } }, undefined, { signal, timeout: 5_000 });
        if (result.isError) throw new Error("MCP не смог прочитать дисциплину из отчёта.");
        const data = toolDataSchema.parse(result.structuredContent);
        calls.push({ name, courseId });
        return data;
      },
      trace: () => ({ server: "vuzmost-report" as const, transport: "in-memory" as const, calls: [...calls] }),
      close,
    };
  } catch (error) {
    await close();
    throw error;
  }
}
