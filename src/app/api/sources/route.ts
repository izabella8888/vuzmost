import { readSourceRegistry } from "@/server/source-mcp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };
export async function GET(request: Request) {
  // No paths, URLs or executable names can be supplied by the browser.
  if (new URL(request.url).search) return Response.json({ error: { code: "BAD_REQUEST", message: "Параметры запроса не поддерживаются." } }, { status: 400, headers });
  try { return Response.json(await readSourceRegistry(request.signal), { headers }); }
  catch { return Response.json({ error: { code: "SOURCE_UNAVAILABLE", message: "Не удалось загрузить справочник источников. Попробуйте ещё раз." } }, { status: 503, headers }); }
}
