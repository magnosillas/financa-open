import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { decrypt, encrypt } from "./crypto";
import { kvDelete, kvGet, kvPut } from "./kv";
import { me } from "./accounts";
import { withTenant } from "./tenant";

/**
 * Token do widget do Android: dá leitura de um resumo mínimo (saldo, gastos do dia) a quem o apresenta, sem passar pelo Access.
 * Cada pessoa tem o seu. O texto do token fica criptografado no tenant (para a pessoa rever em Minha conta) e só o hash
 * entra no índice do sistema, que é por onde o endpoint descobre de quem é o token.
 */
const OWN = "widget.enc";
const INDEX = "widget-tokens.json";
type Index = Record<string, { email: string; createdAt: string }>;

const hash = (t: string) => createHash("sha256").update(t).digest("hex");
const sys = <T>(fn: () => Promise<T>) => withTenant("_system", fn);
const readIndex = () => sys(async () => JSON.parse((await kvGet(INDEX)) ?? "{}") as Index);
const writeIndex = (i: Index) => sys(() => kvPut(INDEX, JSON.stringify(i)));

/** O token da pessoa que está logada, ou null se ainda não criou. */
export async function myWidgetToken(): Promise<string | null> {
  const raw = await kvGet(OWN);
  return raw ? decrypt(raw) : null;
}

/** Cria (ou troca) o token. O anterior para de valer na hora. */
export async function newWidgetToken(): Promise<string> {
  const who = (await me()).email;
  const token = `fw_${randomBytes(32).toString("hex")}`;
  const index = await readIndex();
  for (const [h, v] of Object.entries(index)) if (v.email === who) delete index[h];
  index[hash(token)] = { email: who, createdAt: new Date().toISOString() };
  await kvPut(OWN, encrypt(token));
  await writeIndex(index);
  return token;
}

export async function revokeWidgetToken(): Promise<void> {
  const who = (await me()).email;
  const index = await readIndex();
  for (const [h, v] of Object.entries(index)) if (v.email === who) delete index[h];
  await writeIndex(index);
  await kvDelete(OWN);
}

/** De quem é o token, ou null. */
export async function ownerOfWidgetToken(token: string): Promise<string | null> {
  if (!/^fw_[0-9a-f]{64}$/.test(token)) return null;
  return (await readIndex())[hash(token)]?.email ?? null;
}

/** Invalida o token de qualquer pessoa (apagar os dados dela). Quem chama já conferiu a permissão. */
export async function revokeWidgetTokenOf(email: string): Promise<void> {
  const index = await readIndex();
  for (const [h, v] of Object.entries(index)) if (v.email === email) delete index[h];
  await writeIndex(index);
}
