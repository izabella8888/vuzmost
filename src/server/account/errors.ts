import "server-only";
import { NextResponse } from "next/server";
import type { z } from "zod";
import type { accountErrorSchema } from "@/contracts/account-schemas";

type Code = z.infer<typeof accountErrorSchema>["error"]["code"];
export class AccountError extends Error {
  constructor(public status: number, public code: Code, message: string, public retryAfter?: number) { super(message); }
}
export function accountJson(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store", "Vary": "Cookie" } });
}
export function accountFailure(error: unknown) {
  const failure = error instanceof AccountError ? error : new AccountError(500, "INTERNAL_ERROR", "Не удалось выполнить запрос. Попробуйте ещё раз.");
  const response = accountJson({ error: { code: failure.code, message: failure.message } }, failure.status);
  if (failure.retryAfter) response.headers.set("Retry-After", String(failure.retryAfter));
  return response;
}
