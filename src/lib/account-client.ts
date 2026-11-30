import { z } from "zod";
import { accountErrorSchema, authResponseSchema, logoutResponseSchema, verifyCodeResponseSchema } from "@/contracts/account-schemas";

async function send<T>(path: string, body: unknown, schema: z.ZodType<T>, signal: AbortSignal): Promise<T> {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  signal.addEventListener("abort", cancel, { once: true });
  if (signal.aborted) cancel();
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, 15_000);
  try {
    const response = await fetch(path, {
      method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(body), signal: controller.signal, cache: "no-store", credentials: "same-origin",
    });
    const result: unknown = await response.json();
    controller.signal.throwIfAborted();
    if (!response.ok) {
      const error = accountErrorSchema.safeParse(result);
      throw new Error(error.success ? error.data.error.message : "Не удалось выполнить запрос. Попробуйте ещё раз.");
    }
    const parsed = schema.safeParse(result);
    if (!parsed.success) throw new Error("Не удалось прочитать ответ. Обновите страницу.");
    return parsed.data;
  } catch (error) {
    if (timedOut) throw new Error("Сервер не ответил за 15 секунд. Попробуйте ещё раз.");
    if (error instanceof TypeError || error instanceof SyntaxError) throw new Error("Не удалось связаться с сервером. Попробуйте ещё раз.");
    throw error;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", cancel);
  }
}
export const accountApi = {
  register: (body: { name: string; email: string; password: string }, signal: AbortSignal) => send("/api/auth/register", body, authResponseSchema, signal),
  login: (body: { email: string; password: string }, signal: AbortSignal) => send("/api/auth/login", body, authResponseSchema, signal),
  forgotPassword: (email: string, signal: AbortSignal) => send("/api/auth/forgot-password", { email }, logoutResponseSchema, signal),
  verifyCode: (email: string, code: string, signal: AbortSignal) => send("/api/auth/verify-code", { email, code }, verifyCodeResponseSchema, signal),
  resetPassword: (body: { email: string; resetToken: string; password: string }, signal: AbortSignal) =>
    send("/api/auth/reset-password", body, logoutResponseSchema, signal),
  logout: (signal: AbortSignal) => send("/api/auth/logout", {}, logoutResponseSchema, signal),
};
