import { randomUUID } from "node:crypto";
import { z } from "zod";

const tokenUrl = "https://ngw.devices.sberbank.ru:9443/api/v2/oauth";
const completionUrl = "https://api.giga.chat/v1/chat/completions";
const tokenSchema = z.object({ access_token: z.string().min(1) });
const completionSchema = z.object({
  choices: z.tuple([z.object({
    finish_reason: z.literal("stop"),
    message: z.object({ content: z.string() }),
  })]),
});

async function postJson(url: string, init: RequestInit, operation: string, signal: AbortSignal): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(url, { ...init, method: "POST", redirect: "error", signal });
  } catch {
    throw new Error(`${operation}: не удалось соединиться с GigaChat. Проверьте сеть и сертификаты Node.js.`);
  }
  if (!response.ok) throw new Error(`${operation}: GigaChat вернул HTTP ${response.status}.`);
  try {
    return await response.json();
  } catch {
    throw new Error(`${operation}: сервер вернул некорректный JSON.`);
  }
}

export async function getGigaChatToken(credentials: string, signal = AbortSignal.timeout(15_000)) {
  const result = await postJson(tokenUrl, {
    headers: {
      Accept: "application/json",
      Authorization: `Basic ${credentials}`,
      "Content-Type": "application/x-www-form-urlencoded",
      RqUID: randomUUID(),
    },
    body: new URLSearchParams({ scope: "GIGACHAT_API_PERS" }),
  }, "Получение токена", signal);
  const token = tokenSchema.safeParse(result);
  if (!token.success) throw new Error("GigaChat не вернул токен доступа в ожидаемом формате.");
  return token.data.access_token;
}

export async function getGigaChatJson(
  token: string,
  prompt: string,
  input: string,
  outputSchema: z.ZodType,
  maxTokens: number,
  signal = AbortSignal.timeout(30_000),
): Promise<unknown> {
  const schema = z.toJSONSchema(outputSchema, { target: "draft-7" });
  delete schema.$schema;
  const result = await getGigaChatReply(token, {
    max_tokens: maxTokens,
    response_format: { type: "json_schema", schema, strict: true },
    messages: [{ role: "system", content: prompt }, { role: "user", content: input }],
  }, signal);
  const completion = completionSchema.safeParse(result);
  if (!completion.success) throw new Error("GigaChat вернул неполный ответ или неожиданный формат.");
  try {
    return JSON.parse(completion.data.choices[0].message.content);
  } catch {
    throw new Error("Ответ модели не удалось прочитать как JSON.");
  }
}

export function getGigaChatReply(token: string, payload: Record<string, unknown>, signal: AbortSignal) {
  return postJson(completionUrl, {
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ ...payload, model: "GigaChat-2-Max" }),
  }, "Сравнение тем", signal);
}
