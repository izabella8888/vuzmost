import { randomUUID } from "node:crypto";
import { z } from "zod";
import plans from "../data/demo-catalog.json";

const tokenUrl = "https://ngw.devices.sberbank.ru:9443/api/v2/oauth";
const completionUrl = "https://api.giga.chat/v1/chat/completions";
const model = "GigaChat-2-Max";

const topicComparison = z.object({
  mappings: z.array(z.object({
    targetIndex: z.int().nonnegative(),
    sourceIndex: z.int().nonnegative().nullable(),
  }).strict()),
}).strict();
const completionSchema = z.object({
  choices: z.tuple([z.object({
    finish_reason: z.literal("stop"),
    message: z.object({ content: z.string() }),
  })]),
});
const tokenSchema = z.object({ access_token: z.string().min(1) });

function demoCourse(id: string) {
  const course = plans.flatMap((plan) => plan.courses).find((item) => item.id === id);
  if (!course) throw new Error(`Дисциплина ${id} отсутствует в демонстрационном плане.`);
  return course;
}

async function postJson(url: string, init: RequestInit, operation: string): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(url, {
      ...init, method: "POST", redirect: "error", signal: AbortSignal.timeout(30_000),
    });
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

async function getToken(credentials: string) {
  const result = await postJson(tokenUrl, {
    headers: {
      Accept: "application/json",
      Authorization: `Basic ${credentials}`,
      "Content-Type": "application/x-www-form-urlencoded",
      RqUID: randomUUID(),
    },
    body: new URLSearchParams({ scope: "GIGACHAT_API_PERS" }),
  }, "Получение токена");
  const token = tokenSchema.safeParse(result);
  if (!token.success) throw new Error("GigaChat не вернул токен доступа в ожидаемом формате.");
  return token.data.access_token;
}

async function compareTopics(token: string, source: ReturnType<typeof demoCourse>, target: ReturnType<typeof demoCourse>) {
  const schema = z.toJSONSchema(topicComparison, { target: "draft-7" });
  delete schema.$schema;
  const result = await postJson(completionUrl, {
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      max_tokens: 400,
      response_format: { type: "json_schema", schema, strict: true },
      messages: [
        {
          role: "system",
          content: [
            "Сопоставь темы двух дисциплин по смыслу. Верни ровно одну запись на каждую тему принимающей дисциплины.",
            "Используй индексы от нуля. Если исходная тема покрывает принимающую тему целиком, укажи её индекс.",
            "Если совпадение только частичное или подходящей темы нет, верни null. Используй только переданные темы.",
          ].join(" "),
        },
        {
          role: "user",
          content: JSON.stringify({
            source: { name: source.name, topics: source.topics },
            target: { name: target.name, topics: target.topics },
          }),
        },
      ],
    }),
  }, "Сравнение тем");
  const completion = completionSchema.safeParse(result);
  if (!completion.success) throw new Error("GigaChat вернул неполный ответ или неожиданный формат.");

  let body: unknown;
  try {
    body = JSON.parse(completion.data.choices[0].message.content);
  } catch {
    throw new Error("Ответ модели не удалось прочитать как JSON.");
  }
  const parsed = topicComparison.safeParse(body);
  if (!parsed.success) throw new Error("Ответ модели не соответствует схеме сопоставления.");

  const mappings = parsed.data.mappings;
  const targets = new Set(mappings.map(({ targetIndex }) => targetIndex));
  if (mappings.length !== target.topics.length || targets.size !== target.topics.length
    || mappings.some(({ targetIndex, sourceIndex }) => targetIndex >= target.topics.length
      || (sourceIndex !== null && sourceIndex >= source.topics.length))) {
    throw new Error("Ответ модели содержит пропущенные, повторные или неизвестные индексы тем.");
  }
  return mappings.sort((a, b) => a.targetIndex - b.targetIndex).map(({ targetIndex, sourceIndex }) => ({
    targetTopic: target.topics[targetIndex],
    sourceTopic: sourceIndex === null ? null : source.topics[sourceIndex],
  }));
}

async function main() {
  const pairs = [
    ["a-math", "b-math"],
    ["a-databases", "b-databases"],
    ["a-web", "b-web"],
  ].map(([source, target]) => ({ source: demoCourse(source), target: demoCourse(target) }));
  if (process.argv.includes("--dry-run")) {
    for (const { source, target } of pairs) console.log(`${source.name} → ${target.name}`);
    return;
  }
  const credentials = process.env.GIGACHAT_CREDENTIALS?.trim();
  if (!credentials) throw new Error("Укажите ключ авторизации GigaChat в локальном .env как GIGACHAT_CREDENTIALS.");

  const token = await getToken(credentials);
  for (const { source, target } of pairs) {
    const topics = await compareTopics(token, source, target);
    console.log(JSON.stringify({
      source: source.name, target: target.name,
      sourceHours: source.hours, targetHours: target.hours, topics,
    }, null, 2));
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Не удалось выполнить пробное сравнение.");
  process.exitCode = 1;
});
