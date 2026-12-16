import "server-only";
import { PluggyClient } from "pluggy-sdk";
import { decrypt, encrypt } from "./crypto";
import { kvDelete, kvGet, kvPut } from "./kv";
import { me } from "./accounts";

/** Credenciais da Pluggy de cada tenant, criptografadas no banco (chave em SECRETS_KEY). */
export type Creds = { clientId: string; clientSecret: string; itemIds: string[] };
const KEY = "pluggy.enc";

const ids = (s: string) => s.split(/[,\s]+/).map((x) => x.trim()).filter(Boolean);
const fromEnv = (): Creds | null => {
  const { PLUGGY_CLIENT_ID: clientId, PLUGGY_CLIENT_SECRET: clientSecret } = process.env;
  return clientId && clientSecret ? { clientId, clientSecret, itemIds: ids(process.env.PLUGGY_ITEM_IDS ?? "") } : null;
};

/** As do próprio tenant; na falta, as variáveis de ambiente, só para o PC ("default") e o admin (quem já usava assim). */
export async function credentials(): Promise<Creds | null> {
  const raw = await kvGet(KEY);
  if (raw) return JSON.parse(decrypt(raw)) as Creds;
  return (await me()).admin ? fromEnv() : null;
}

export async function saveCredentials(clientId: string, clientSecret: string, itemIds: string): Promise<void> {
  const old = await kvGet(KEY).then((r) => (r ? (JSON.parse(decrypt(r)) as Creds) : null));
  const c: Creds = { clientId: clientId.trim(), clientSecret: clientSecret.trim() || old?.clientSecret || "", itemIds: ids(itemIds) };
  if (!c.clientId || !c.clientSecret) throw new Error("Informe o Client ID e o Client Secret.");
  await new PluggyClient({ clientId: c.clientId, clientSecret: c.clientSecret }).fetchCategories(); // confere que a Pluggy aceita antes de guardar
  await kvPut(KEY, encrypt(JSON.stringify(c)));
}
export const clearCredentials = () => kvDelete(KEY);

const clients = new Map<string, PluggyClient>();
/** Cliente da Pluggy do tenant atual (troca client id + secret por uma API key e renova sozinha). Só no servidor. */
export async function pluggy(): Promise<{ client: PluggyClient; itemIds: string[] }> {
  const c = await credentials();
  if (!c) throw new Error("Cadastre suas credenciais da Pluggy em Minha conta.");
  const k = `${c.clientId}:${c.clientSecret}`;
  if (!clients.has(k)) clients.set(k, new PluggyClient({ clientId: c.clientId, clientSecret: c.clientSecret }));
  return { client: clients.get(k)!, itemIds: c.itemIds };
}
