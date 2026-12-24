import "server-only";
import { cookies } from "next/headers";
import { me, readUsers } from "./accounts";
import { DK_COOKIE, dataKey } from "./dk";
import { checkKey, newVault, rewrapPassword, rewrapRecovery, unlockVault, MIN_PASSWORD, type Vault } from "./keywrap";
import { hasDb, kvGet, kvMigrateToKey, kvPut, VAULT_KEY } from "./kv";

/**
 * Proteção dos dados com senha própria. O cofre ("vault.json") guarda a chave de dados da pessoa embrulhada pela senha dela
 * e por um código de recuperação. A chave de dados volta para o navegador num cookie; o servidor só a usa enquanto atende o pedido.
 * - off: PC sem login (ou sem Postgres): não se aplica.
 * - optional: ainda sem cofre; a pessoa pode criar. - setup: sem cofre e obrigatório (convidados novos).
 * - locked: tem cofre mas este aparelho não digitou a senha. - open: destrancado.
 */
export type VaultStatus = "off" | "optional" | "setup" | "locked" | "open";
export { MIN_PASSWORD };

const readVault = async (): Promise<Vault | null> => {
  const raw = await kvGet(VAULT_KEY);
  return raw ? (JSON.parse(raw) as Vault) : null;
};

export async function vaultStatus(): Promise<VaultStatus> {
  if (!hasDb) return "off";
  const who = await me();
  if (who.email === "default" || !who.allowed) return "off";
  const v = await readVault();
  if (v) {
    const dk = await dataKey();
    return dk && checkKey(v, dk) ? "open" : "locked";
  }
  return (await readUsers()).find((u) => u.email === who.email)?.vault ? "setup" : "optional";
}

async function setCookie(dk: Buffer) {
  (await cookies()).set(DK_COOKIE, dk.toString("base64url"), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 400, // digita a senha uma vez por aparelho
  });
}

// Freio de tentativas de senha por pessoa (em memória: basta contra quem já passou pelo login do Access).
const tries = new Map<string, { n: number; at: number }>();
async function throttle(email: string) {
  const t = tries.get(email);
  if (t && Date.now() - t.at < 10 * 60_000 && t.n >= 8) throw new Error("Muitas tentativas. Espere alguns minutos.");
}
const failed = (email: string) => {
  const t = tries.get(email);
  tries.set(email, { n: t && Date.now() - t.at < 10 * 60_000 ? t.n + 1 : 1, at: Date.now() });
};

/** Cria o cofre, passa os dados que já existem para a chave pessoal e devolve o código de recuperação (mostrado uma única vez). */
export async function createVault(password: string): Promise<string> {
  const st = await vaultStatus();
  if (st !== "optional" && st !== "setup") throw new Error("Os dados desta conta já estão protegidos.");
  const { vault, dk, recovery } = await newVault(password);
  await kvPut(VAULT_KEY, JSON.stringify(vault));
  await setCookie(dk);
  await kvMigrateToKey(dk);
  return recovery;
}

/** Destranca este aparelho com a senha (ou com o código de recuperação). */
export async function unlock(secret: string, by: "password" | "recovery"): Promise<void> {
  const email = (await me()).email;
  await throttle(email);
  const v = await readVault();
  if (!v) throw new Error("Esta conta ainda não tem senha de proteção.");
  const dk = await unlockVault(v, secret, by);
  if (!dk) {
    failed(email);
    throw new Error(by === "password" ? "Senha incorreta." : "Código de recuperação incorreto.");
  }
  tries.delete(email);
  await setCookie(dk);
  await kvMigrateToKey(dk); // recolhe qualquer valor que tenha sido gravado com a chave do servidor
}

export async function lockDevice(): Promise<void> {
  (await cookies()).delete(DK_COOKIE);
}

/** O cofre e a chave de dados, para quem acabou de digitar a senha certa. */
async function withPassword(password: string): Promise<{ v: Vault; dk: Buffer }> {
  const email = (await me()).email;
  await throttle(email);
  const v = await readVault();
  const dk = v && (await unlockVault(v, password, "password"));
  if (!v || !dk) {
    failed(email);
    throw new Error("A senha atual está incorreta.");
  }
  return { v, dk };
}

export async function changePassword(oldPassword: string, newPassword: string): Promise<void> {
  const { v, dk } = await withPassword(oldPassword);
  await kvPut(VAULT_KEY, JSON.stringify(await rewrapPassword(v, dk, newPassword)));
}

/** Gera outro código de recuperação (mostrado uma única vez); o anterior deixa de valer. */
export async function changeRecovery(password: string): Promise<string> {
  const { v, dk } = await withPassword(password);
  const { vault, recovery } = await rewrapRecovery(v, dk);
  await kvPut(VAULT_KEY, JSON.stringify(vault));
  return recovery;
}

/** A chave de dados em texto, só para montar o link de configuração do app do Android (a página é da própria pessoa). */
export async function dataKeyForDevice(): Promise<string | null> {
  const dk = await dataKey();
  return dk ? dk.toString("base64url") : null;
}
