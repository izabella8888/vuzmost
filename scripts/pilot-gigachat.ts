import { z } from "zod";
import plans from "../data/demo-catalog.json";
import { getGigaChatJson, getGigaChatToken } from "../src/server/gigachat-transport";

const topicComparison = z.object({
  mappings: z.array(z.object({
    targetIndex: z.int().nonnegative(),
    sourceIndex: z.int().nonnegative().nullable(),
  }).strict()),
}).strict();

function demoCourse(id: string) {
  const course = plans.flatMap((plan) => plan.courses).find((item) => item.id === id);
  if (!course) throw new Error(`Дисциплина ${id} отсутствует в демонстрационном плане.`);
  return course;
}

async function compareTopics(token: string, source: ReturnType<typeof demoCourse>, target: ReturnType<typeof demoCourse>) {
  const prompt = [
    "Сопоставь темы двух дисциплин по смыслу. Верни ровно одну запись на каждую тему принимающей дисциплины.",
    "Используй индексы от нуля. Если исходная тема покрывает принимающую тему целиком, укажи её индекс.",
    "Если совпадение только частичное или подходящей темы нет, верни null. Используй только переданные темы.",
  ].join(" ");
  const input = JSON.stringify({
    source: { name: source.name, topics: source.topics },
    target: { name: target.name, topics: target.topics },
  });
  const body = await getGigaChatJson(token, prompt, input, topicComparison, 400);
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

  const token = await getGigaChatToken(credentials);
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
