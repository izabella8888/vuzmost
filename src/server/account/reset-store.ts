import "server-only";
import { createClient } from "redis";
import { AccountError } from "./errors";

const codeLifetime = 600;
const grantLifetime = 600;
const sendCooldown = 60;
const sendWindow = 3600;
const maxSends = 5;
const maxGuesses = 5;

const issueScript = `
local remaining = redis.call('TTL', KEYS[2])
if remaining >= 0 then return math.max(1, remaining) end
local count = tonumber(redis.call('GET', KEYS[3]) or '0')
if count >= tonumber(ARGV[6]) then return math.max(1, redis.call('TTL', KEYS[3])) end
if redis.call('INCR', KEYS[3]) == 1 then redis.call('EXPIRE', KEYS[3], ARGV[5]) end
redis.call('SET', KEYS[2], '1', 'EX', ARGV[4])
redis.call('DEL', KEYS[1])
redis.call('HSET', KEYS[1], 'digest', ARGV[1], 'binding', ARGV[2], 'attempts', 0)
redis.call('EXPIRE', KEYS[1], ARGV[3])
return 0
`;

const verifyScript = `
local digest = redis.call('HGET', KEYS[1], 'digest')
if not digest then return 0 end
local binding = redis.call('HGET', KEYS[1], 'binding')
if digest ~= ARGV[1] or binding == '' then
  if redis.call('HINCRBY', KEYS[1], 'attempts', 1) >= tonumber(ARGV[4]) then
    redis.call('DEL', KEYS[1])
  end
  return 0
end
redis.call('DEL', KEYS[1])
redis.call('SET', KEYS[2], ARGV[2] .. ':' .. binding, 'EX', ARGV[3])
return 1
`;

export function resetUnavailable() {
  return new AccountError(503, "RESET_UNAVAILABLE", "Восстановление пароля временно недоступно. Попробуйте позже.");
}

function createResetClient(url: string) {
  return createClient({
    url, disableOfflineQueue: true, socket: { connectTimeout: 2_000, reconnectStrategy: false },
  });
}

type ResetClient = ReturnType<typeof createResetClient>;
let client: ResetClient | undefined;
let connecting: Promise<ResetClient> | undefined;

async function redis() {
  if (client?.isReady) return client;
  if (!connecting) {
    const url = process.env.REDIS_URL;
    if (!url) throw resetUnavailable();
    const connection = createResetClient(url);
    connection.on("error", () => {});
    connecting = connection.connect().then(() => {
      client = connection;
      return connection;
    }).finally(() => { connecting = undefined; });
  }
  return connecting;
}

async function run<T>(operation: (client: ResetClient) => Promise<T>) {
  try {
    const client = await redis();
    return await operation(client.withCommandOptions({ abortSignal: AbortSignal.timeout(3_000) }));
  } catch {
    throw resetUnavailable();
  }
}

export function resetStore(accountKey: string) {
  // Keep all per-account keys in the same Redis Cluster hash slot.
  const prefix = `vuzmost:password-reset:{${accountKey}}`;
  const code = `${prefix}:code`;
  const grant = `${prefix}:grant`;
  return {
    async issue(digest: string, binding: string) {
      const wait = await run((redis) => redis.eval(issueScript, {
        keys: [code, `${prefix}:cooldown`, `${prefix}:window`],
        arguments: [digest, binding, String(codeLifetime), String(sendCooldown), String(sendWindow), String(maxSends)],
      }));
      if (typeof wait !== "number") throw resetUnavailable();
      return wait;
    },
    async verify(digest: string, tokenDigest: string) {
      return await run((redis) => redis.eval(verifyScript, {
        keys: [code, grant], arguments: [digest, tokenDigest, String(grantLifetime), String(maxGuesses)],
      })) === 1;
    },
    grant: () => run((redis) => redis.get(grant)),
    async consume(expected: string) {
      return await run((redis) => redis.eval(
        "if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end return 0",
        { keys: [grant], arguments: [expected] },
      )) === 1;
    },
  };
}
