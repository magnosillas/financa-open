import nodemailer from "nodemailer";

export const canMail = () => !!(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);

/** SMTP_HOST, SMTP_USER e SMTP_PASS (SMTP_PORT padrão 465, SMTP_FROM opcional). Sem eles, não envia e devolve false. */
export async function sendMail(to: string, subject: string, text: string, attachments?: { filename: string; content: string }[]): Promise<boolean> {
  const { SMTP_HOST: host, SMTP_USER: user, SMTP_PASS: pass, SMTP_PORT, SMTP_FROM } = process.env;
  if (!host || !user || !pass) return false;
  const port = Number(SMTP_PORT) || 465;
  const t = nodemailer.createTransport({ host, port, secure: port === 465, auth: { user, pass }, connectionTimeout: 10000, socketTimeout: 15000 });
  try {
    await t.sendMail({ from: SMTP_FROM || user, to, subject, text, attachments });
    return true;
  } catch {
    return false; // convite já foi liberado; o e-mail é só aviso
  }
}
