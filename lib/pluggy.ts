import "server-only";
import { PluggyClient } from "pluggy-sdk";
import { decrypt, encrypt } from "./crypto";
import { kvDelete, kvGet, kvPut } from "./kv";
import { isOwner } from "./accounts";

/** Credenciais da Pluggy de cada tenant, criptografadas no banco (chave em SECRETS_KEY). */
export type Creds = { clientId: string; clientSecret: string; itemIds: string[] };
const KEY = "pluggy.enc";

const ids = (s: string) => s.split(/[,\s]+/).map((x) => x.trim()).filter(Boolean);
const fromEnv = (): Creds | null => {
  const { PLUGGY_CLIENT_ID: clientId, PLUGGY_CLIENT_SECRET: clientSecret } = process.env;
  return clientId && clientSecret ? { clientId, clientSecret, itemIds: ids(process.env.PLUGGY_ITEM_IDS ?? "") } : null;
};

/** As do próprio tenant; na falta, as variáveis de ambiente, só para o PC ("default") e o primeiro admin (quem já usava assim). Outro admin não herda as contas do dono. */
export async function credentials(): Promise<Creds | null> {
  const raw = await kvGet(KEY);
  const base = raw ? (JSON.parse(decrypt(raw)) as Creds) : (await isOwner()) ? fromEnv() : null;
  if (!base) return null;
  const x = await readExtra();
  return { ...base, itemIds: [...new Set([...base.itemIds, ...x.add])].filter((i) => !x.del.includes(i)) };
}

/** Bancos ligados pelo botão "Conectar banco" (add) e tirados da lista (del). IDs não são segredo: vão sem criptografia, então funciona até sem SECRETS_KEY. */
const ITEMS = "pluggy.items";
type Extra = { add: string[]; del: string[] };
const readExtra = async (): Promise<Extra> => {
  const r = await kvGet(ITEMS);
  return r ? (JSON.parse(r) as Extra) : { add: [], del: [] };
};

export async function saveCredentials(clientId: string, clientSecret: string, itemIds?: string): Promise<void> {
  const old = await kvGet(KEY).then((r) => (r ? (JSON.parse(decrypt(r)) as Creds) : null));
  const c: Creds = { clientId: clientId.trim(), clientSecret: clientSecret.trim() || old?.clientSecret || "", itemIds: itemIds === undefined ? old?.itemIds ?? [] : ids(itemIds) };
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

/** Token de 30 min para o widget Pluggy Connect abrir no navegador. Com `updateItemId`, o widget reconecta aquele banco. */
export async function connectToken(updateItemId?: string): Promise<string> {
  const { client } = await pluggy();
  return (await client.createConnectToken(updateItemId)).accessToken;
}

/** Guarda o banco que o widget acabou de conectar (confere antes que a Pluggy conhece o item). */
export async function addItem(id: string): Promise<void> {
  const { client } = await pluggy();
  await client.fetchItem(id);
  const x = await readExtra();
  await kvPut(ITEMS, JSON.stringify({ add: [...new Set([...x.add, id])], del: x.del.filter((i) => i !== id) }));
}

/** Tira o banco do app (não apaga nada na Pluggy). */
export async function removeItem(id: string): Promise<void> {
  const x = await readExtra();
  await kvPut(ITEMS, JSON.stringify({ add: x.add.filter((i) => i !== id), del: [...new Set([...x.del, id])] }));
}

export type BankItem = { id: string; name: string; status: string; updatedAt?: string; problem: boolean; error?: string };
/** Bancos conectados com o estado de cada um (para a tela Minha conta). */
export async function listItems(): Promise<BankItem[]> {
  const c = await credentials();
  if (!c || c.itemIds.length === 0) return [];
  const { client } = await pluggy();
  return Promise.all(c.itemIds.map(async (id): Promise<BankItem> => {
    try {
      const it = await client.fetchItem(id);
      const problem = ["LOGIN_ERROR", "OUTDATED", "WAITING_USER_INPUT", "WAITING_USER_ACTION"].includes(it.status) || it.executionStatus === "ERROR";
      return { id, name: it.connector.name, status: it.status, updatedAt: it.lastUpdatedAt ? new Date(it.lastUpdatedAt).toISOString() : undefined, problem };
    } catch (e) {
      return { id, name: `Item ${id.slice(0, 8)}…`, status: "ERROR", problem: true, error: (e as Error).message };
    }
  }));
}
