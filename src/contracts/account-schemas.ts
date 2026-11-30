import { z } from "zod";

const email = z.string().trim().toLowerCase().max(254).pipe(z.email());
export const minRegistrationPasswordLength = 8;
export const maxPasswordLength = 128;
export const registerSchema = z.object({
  name: z.string().trim().min(1).max(80), email,
  password: z.string().min(minRegistrationPasswordLength).max(maxPasswordLength),
}).strict();
export const loginSchema = z.object({ email, password: z.string().min(1).max(maxPasswordLength) }).strict();
export const logoutSchema = z.object({}).strict();
export const accountUserSchema = z.object({
  id: z.string(), name: z.string(), email: z.string(), createdAt: z.iso.datetime(),
}).strict();
export const authResponseSchema = z.object({ user: accountUserSchema }).strict();
export const meResponseSchema = z.object({ user: accountUserSchema.nullable() }).strict();
export const logoutResponseSchema = z.object({ ok: z.literal(true) }).strict();
export const accountErrorSchema = z.object({ error: z.object({
  code: z.enum(["BAD_REQUEST", "INVALID_CREDENTIALS", "UNAUTHORIZED", "FORBIDDEN", "EMAIL_IN_USE", "PAYLOAD_TOO_LARGE", "UNSUPPORTED_MEDIA_TYPE", "RATE_LIMITED", "DATABASE_UNAVAILABLE", "INTERNAL_ERROR"]),
  message: z.string(),
}).strict() }).strict();
export type AccountUser = z.infer<typeof accountUserSchema>;
