import { z } from "zod";

export const maxEmailLength = 254;
export const invalidEmailMessage = "Введите почту в формате name@gmail.com.";
export const emailSchema = z.string().trim().toLowerCase().max(maxEmailLength).pipe(z.email());
const registrationEmailDomains = new Set([
  "yandex.ru", "ya.ru", "yandex.com", "yandex.by", "yandex.kz",
  "mail.ru", "inbox.ru", "list.ru", "bk.ru", "internet.ru",
  "gmail.com", "googlemail.com",
]);
export const registrationEmailDomainMessage = "Для регистрации используйте почту Яндекса, Mail.ru или Gmail.";
export function isRegistrationEmailDomainAllowed(address: string) {
  const separator = address.lastIndexOf("@");
  return separator >= 0 && registrationEmailDomains.has(address.slice(separator + 1).trim().toLowerCase());
}
export const registrationEmailSchema = emailSchema.refine((value) => {
  const at = value.lastIndexOf("@");
  return at <= 64 && value.slice(at + 1).split(".").every((label) => label.length <= 63 && !label.endsWith("-"));
}, { message: invalidEmailMessage, abort: true })
  .refine(isRegistrationEmailDomainAllowed, registrationEmailDomainMessage);

export const minRegistrationPasswordLength = 8;
export const maxPasswordLength = 128;
const newPassword = z.string().min(minRegistrationPasswordLength).max(maxPasswordLength);

export const registerSchema = z.object({
  name: z.string().trim().min(1).max(80),
  email: registrationEmailSchema,
  password: newPassword,
}).strict();
export const loginSchema = z.object({ email: emailSchema, password: z.string().min(1).max(maxPasswordLength) }).strict();
export const forgotPasswordSchema = z.object({ email: emailSchema }).strict();
export const verifyCodeSchema = z.object({ email: emailSchema, code: z.string().regex(/^\d{8}$/) }).strict();
const resetToken = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
export const verifyCodeResponseSchema = z.object({ resetToken }).strict();
export const resetPasswordSchema = z.object({ email: emailSchema, resetToken, password: newPassword }).strict();
export const logoutSchema = z.object({}).strict();
export const accountUserSchema = z.object({
  id: z.string(), name: z.string(), email: z.string(), createdAt: z.iso.datetime(),
}).strict();
export const authResponseSchema = z.object({ user: accountUserSchema }).strict();
export const meResponseSchema = z.object({ user: accountUserSchema.nullable() }).strict();
export const logoutResponseSchema = z.object({ ok: z.literal(true) }).strict();
export const accountErrorSchema = z.object({ error: z.object({
  code: z.enum(["BAD_REQUEST", "INVALID_CREDENTIALS", "UNAUTHORIZED", "FORBIDDEN", "EMAIL_IN_USE", "EMAIL_DOMAIN_NOT_ALLOWED", "PAYLOAD_TOO_LARGE", "UNSUPPORTED_MEDIA_TYPE", "RATE_LIMITED", "DATABASE_UNAVAILABLE", "RESET_UNAVAILABLE", "INVALID_RESET_CODE", "INVALID_RESET_TOKEN", "INTERNAL_ERROR"]),
  message: z.string(),
}).strict() }).strict();
export type AccountUser = z.infer<typeof accountUserSchema>;
