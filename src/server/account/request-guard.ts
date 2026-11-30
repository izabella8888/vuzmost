import "server-only";
import { AccountError } from "./errors";

const loopback = new Set(["localhost", "127.0.0.1", "[::1]"]);
export function applicationOrigin(request: Request) {
  const configured = process.env.VUZMOST_APP_ORIGIN;
  const target = new URL(configured || request.url);
  // Next.js может подставить localhost во внутренний URL запроса.
  // Для локального запуска сверяем Origin с фактическим Host браузера.
  if (!configured && request.headers.has("host")) {
    const host = request.headers.get("host")!;
    if (!/^(localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/.test(host)) {
      throw new AccountError(503, "INTERNAL_ERROR", "Вход временно недоступен. Проверьте адрес приложения.");
    }
    target.host = host;
  }
  if (!(["https:", "http:"].includes(target.protocol)) || target.username || target.password
      || (target.protocol === "http:" && !loopback.has(target.hostname))
      || (!configured && !loopback.has(target.hostname))) {
    throw new AccountError(503, "INTERNAL_ERROR", "Вход временно недоступен. Проверьте адрес приложения.");
  }
  return target.origin;
}
export async function readAccountJson(request: Request): Promise<unknown> {
  if (new URL(request.url).search) throw new AccountError(400, "BAD_REQUEST", "Некорректные параметры запроса.");
  if (request.headers.get("origin") !== applicationOrigin(request)) {
    throw new AccountError(403, "FORBIDDEN", "Запрос отправлен с недопустимого адреса. Обновите страницу приложения.");
  }
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    throw new AccountError(415, "UNSUPPORTED_MEDIA_TYPE", "Ожидается запрос JSON.");
  }
  const maximum = 16 * 1024;
  if (Number(request.headers.get("content-length")) > maximum) throw tooLarge();
  const reader = request.body?.getReader();
  if (!reader) throw badRequest();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > maximum) { await reader.cancel(); throw tooLarge(); }
      chunks.push(value);
    }
    try { return JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch { throw badRequest(); }
  } finally { reader.releaseLock(); }
}
function tooLarge() { return new AccountError(413, "PAYLOAD_TOO_LARGE", "Запрос слишком большой."); }
export function badRequest(message = "Проверьте заполнение полей.") { return new AccountError(400, "BAD_REQUEST", message); }
