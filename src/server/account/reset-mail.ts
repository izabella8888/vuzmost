import "server-only";
import { createTransport } from "nodemailer";
import { resetUnavailable } from "./reset-store";

export function passwordResetMailer() {
  const { SMTP_HOST: host, SMTP_FROM: from, SMTP_USER: user, SMTP_PASSWORD: pass } = process.env;
  const port = Number(process.env.SMTP_PORT || 587);
  if (!host || !from || !Number.isInteger(port) || port < 1 || port > 65535 || Boolean(user) !== Boolean(pass)) {
    throw resetUnavailable();
  }
  const secure = port === 465 || process.env.SMTP_SECURE === "true";
  const transport = createTransport({
    host, port, secure, requireTLS: !secure,
    auth: user && pass ? { user, pass } : undefined,
    dnsTimeout: 5_000, connectionTimeout: 5_000, greetingTimeout: 5_000, socketTimeout: 10_000,
  });

  return async (email: string, code: string) => {
    await transport.sendMail({
      from, to: { name: "", address: email }, subject: "Код для сброса пароля ВузМоста",
      text: `Код для сброса пароля ВузМоста: ${code}\n\nОн действует 10 минут. Если вы не запрашивали сброс, это письмо можно проигнорировать.`,
    });
  };
}
