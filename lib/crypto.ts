import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/** AES-256-GCM. A chave (32 bytes em base64) vem de SECRETS_KEY; sem ela não se grava segredo no banco. Gere com: openssl rand -base64 32 */
const key = () => {
  const k = Buffer.from(process.env.SECRETS_KEY ?? "", "base64");
  if (k.length !== 32) throw new Error("Falta SECRETS_KEY (32 bytes em base64) para guardar credenciais.");
  return k;
};

export function encrypt(data: string | Buffer): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const body = Buffer.concat([c.update(data as string, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), body].map((b) => b.toString("base64")).join(".");
}

export const decrypt = (blob: string): string => decryptBytes(blob).toString("utf8");
export function decryptBytes(blob: string): Buffer {
  const [iv, tag, body] = blob.split(".").map((s) => Buffer.from(s, "base64"));
  const d = createDecipheriv("aes-256-gcm", key(), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(body), d.final()]);
}
