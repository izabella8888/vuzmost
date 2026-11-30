import "server-only";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { CallToolResultSchema } from "@modelcontextprotocol/sdk/types.js";
import { sourceRegistrySchema, sourcesResponseSchema } from "@/contracts/source-schemas";

const sourceDirectory = join(process.cwd(), "data", "mcp-sources");
const registryFile = join(sourceDirectory, "registry.json");
let active = 0;

/** Third-party executable, not our own MCP server under another name. */
export async function openSourceMcp(signal: AbortSignal) {
  signal.throwIfAborted();
  const require = createRequire(join(process.cwd(), "package.json"));
  const entry = join(dirname(require.resolve("@modelcontextprotocol/server-filesystem/package.json")), "dist", "index.js");
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [entry, "--read-only", "--confine-roots", sourceDirectory],
    // Never inherit .env, GigaChat keys or account configuration.
    env: {}, stderr: "ignore", cwd: sourceDirectory, maxBufferSize: 256 * 1024,
  });
  const client = new Client({ name: "vuzmost-source-reader", version: "1.0.0" });
  const close = async () => { await Promise.allSettled([client.close(), transport.close()]); };
  try {
    await client.connect(transport, { signal, timeout: 10_000 });
    const { tools } = await client.listTools({}, { signal, timeout: 10_000 });
    if (!tools.some((tool) => tool.name === "read_text_file")) throw new Error("Инструмент чтения недоступен.");
    return { client, tools, close };
  } catch (error) { await close(); throw error; }
}

export async function readSourceRegistry(signal: AbortSignal) {
  if (active >= 2) throw new Error("Источник временно занят.");
  active++;
  try {
    const deadline = AbortSignal.any([signal, AbortSignal.timeout(10_000)]);
    const connection = await openSourceMcp(deadline);
    try {
      const result = CallToolResultSchema.parse(await connection.client.callTool({ name: "read_text_file", arguments: { path: registryFile } }, undefined, { signal: deadline, timeout: 10_000 }));
      if (result.isError) throw new Error("Не удалось прочитать справочник.");
      const text = result.content.filter((block) => block.type === "text").map((block) => block.text).join("\n");
      if (text.length > 100_000) throw new Error("Справочник слишком большой.");
      const registry = sourceRegistrySchema.parse(JSON.parse(text));
      return sourcesResponseSchema.parse({ ...registry, mcp: {
        package: "@modelcontextprotocol/server-filesystem", version: "2.4.0", transport: "stdio",
        tool: "read_text_file", file: "registry.json",
      } });
    } finally { await connection.close(); }
  } finally { active--; }
}
