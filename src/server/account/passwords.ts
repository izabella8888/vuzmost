import "server-only";
import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { AccountError } from "./errors";

const cost = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
let running = 0;
async function derive(password: string, salt: Buffer) {
  if (running >= 4) throw new AccountError(429, "RATE_LIMITED", "Слишком много запросов. Повторите чуть позже.", 2);
  running++;
  try {
    return await new Promise<Buffer>((resolve, reject) => {
      scrypt(password, salt, 64, cost, (error, key) => error ? reject(error) : resolve(key));
    });
  } finally { running--; }
}
export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const key = await derive(password, salt);
  return `scrypt-v1$32768$8$3$${salt.toString("hex")}$${key.toString("hex")}`;
}
export async function verifyPassword(password: string, encoded?: string) {
  const parts = encoded?.split("$");
  const valid = parts?.length === 6 && parts.slice(0, 4).join("$") === "scrypt-v1$32768$8$3"
    && /^[a-f0-9]{32}$/.test(parts[4]) && /^[a-f0-9]{128}$/.test(parts[5]);
  const salt = valid ? Buffer.from(parts![4], "hex") : Buffer.alloc(16);
  const expected = valid ? Buffer.from(parts![5], "hex") : Buffer.alloc(64);
  const actual = await derive(password, salt);
  return timingSafeEqual(expected, actual) && Boolean(valid);
}
