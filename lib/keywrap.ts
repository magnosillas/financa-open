import { createCipheriv, createDecipheriv, randomBytes, scrypt } from "node:crypto";

/**
 * Chave pessoal de dados. Cada pessoa tem uma chave aleatória de 256 bits (a "chave de dados") que tranca os dados dela.
 * Ela só existe embrulhada: uma vez pela senha, outra pelo código de recuperação. Quem tem só o banco não abre nada.
 * Este arquivo é puro (sem banco nem Next) para poder ser testado sozinho.
 */
export type Vault = { v: 1; saltP: string; wrapP: string; saltR: string; wrapR: string; check: string };
export const MIN_PASSWORD = 12;

const KDF = { N: 2 ** 15, r: 8, p: 1, maxmem: 128 * 1024 * 1024 };
const kek = (secret: string, salt: Buffer) =>
  new Promise<Buffer>((ok, bad) => scrypt(secret.normalize("NFKC"), salt, 32, KDF, (e, k) => (e ? bad(e) : ok(k))));

/** AES-256-GCM: "iv.tag.texto" em base64. */
export function sealWith(key: Buffer, data: string | Buffer): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key, iv);
  const body = Buffer.concat([c.update(data as string), c.final()]);
  return [iv, c.getAuthTag(), body].map((b) => b.toString("base64")).join(".");
}
/** Falha (lança) se a chave estiver errada ou o dado, adulterado. */
export function openWith(key: Buffer, blob: string): Buffer {
  const [iv, tag, body] = blob.split(".").map((s) => Buffer.from(s, "base64"));
  const d = createDecipheriv("aes-256-gcm", key, iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(body), d.final()]);
}

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
/** 160 bits em 32 letras/números, em grupos de 4: fácil de copiar no papel. */
export function newRecoveryCode(): string {
  const bytes = randomBytes(20);
  let bits = 0, acc = 0, out = "";
  for (const b of bytes) {
    acc = (acc << 8) | b;
    bits += 8;
    while (bits >= 5) out += B32[(acc >>> (bits -= 5)) & 31];
  }
  return out.match(/.{4}/g)!.join("-");
}
export const normalizeRecovery = (c: string) => c.toUpperCase().replace(/[^A-Z2-7]/g, "");

export async function newVault(password: string): Promise<{ vault: Vault; dk: Buffer; recovery: string }> {
  if (password.length < MIN_PASSWORD) throw new Error(`A senha precisa ter pelo menos ${MIN_PASSWORD} caracteres.`);
  const dk = randomBytes(32);
  const recovery = newRecoveryCode();
  const saltP = randomBytes(16), saltR = randomBytes(16);
  const [kp, kr] = await Promise.all([kek(password, saltP), kek(normalizeRecovery(recovery), saltR)]);
  const vault: Vault = { v: 1, saltP: saltP.toString("base64"), wrapP: sealWith(kp, dk), saltR: saltR.toString("base64"), wrapR: sealWith(kr, dk), check: sealWith(dk, "ok") };
  return { vault, dk, recovery };
}

/** A chave de dados, ou null se a senha (ou o código) estiver errada. */
export async function unlockVault(vault: Vault, secret: string, by: "password" | "recovery"): Promise<Buffer | null> {
  try {
    const p = by === "password";
    const k = await kek(p ? secret : normalizeRecovery(secret), Buffer.from(p ? vault.saltP : vault.saltR, "base64"));
    return openWith(k, p ? vault.wrapP : vault.wrapR);
  } catch {
    return null;
  }
}

/** Esta chave é a do cofre? (barato: não usa a senha) */
export function checkKey(vault: Vault, dk: Buffer): boolean {
  try {
    return openWith(dk, vault.check).toString() === "ok";
  } catch {
    return false;
  }
}

/** Troca só o código de recuperação: a senha e a chave de dados continuam valendo, e o código antigo deixa de abrir. */
export async function rewrapRecovery(vault: Vault, dk: Buffer): Promise<{ vault: Vault; recovery: string }> {
  const recovery = newRecoveryCode();
  const saltR = randomBytes(16);
  return { recovery, vault: { ...vault, saltR: saltR.toString("base64"), wrapR: sealWith(await kek(normalizeRecovery(recovery), saltR), dk) } };
}

/** Troca só a senha: a chave de dados e o código de recuperação continuam valendo. */
export async function rewrapPassword(vault: Vault, dk: Buffer, password: string): Promise<Vault> {
  if (password.length < MIN_PASSWORD) throw new Error(`A senha precisa ter pelo menos ${MIN_PASSWORD} caracteres.`);
  const saltP = randomBytes(16);
  return { ...vault, saltP: saltP.toString("base64"), wrapP: sealWith(await kek(password, saltP), dk) };
}
