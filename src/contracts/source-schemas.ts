import { z } from "zod";

const officialUrl = z.url().refine((value) => {
  const url = new URL(value);
  return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password;
}, "Ожидается ссылка на учебный план.");

export const sourceRegistrySchema = z.object({
  items: z.array(z.object({
    id: z.string().min(1).max(100),
    university: z.string().min(1).max(200),
    program: z.string().min(1).max(300),
    url: officialUrl,
  }).strict()).max(250),
}).strict();

export const sourcesResponseSchema = sourceRegistrySchema.extend({
  mcp: z.object({
    package: z.literal("@modelcontextprotocol/server-filesystem"),
    version: z.literal("2.4.0"), transport: z.literal("stdio"),
    tool: z.literal("read_text_file"), file: z.literal("registry.json"),
  }).strict(),
}).strict();
