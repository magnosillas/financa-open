import "server-only";
import { monthLabel } from "./analytics";
import { kvDelete, kvGet, kvList, kvPrefetch, kvPut, kvRequest } from "./kv";

export type Msg = { role: "user" | "assistant"; content: string };
export type SavedChat = {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  month: string;
  messages: Msg[];
};

// O id vira nome de arquivo: só aceita UUID.
export const isChatId = (id: unknown): id is string =>
  typeof id === "string" && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id);
const key = (id: string) => `chats/${id}.json`;

export async function readChat(id: string): Promise<SavedChat | null> {
  if (!isChatId(id)) return null;
  try {
    return JSON.parse((await kvGet(key(id))) ?? "null") as SavedChat | null;
  } catch {
    return null;
  }
}

export const listChats = (): Promise<SavedChat[]> => kvRequest(async () => {
  const names = await kvList("chats");
  await kvPrefetch(names);
  const chats = await Promise.all(names.filter((n) => n.endsWith(".json")).map((n) => readChat(n.slice("chats/".length, -".json".length))));
  return chats.filter((c) => c !== null).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
});

export async function saveChat(id: string, month: string, messages: Msg[]): Promise<void> {
  if (!isChatId(id)) return;
  const now = new Date().toISOString();
  const old = await readChat(id);
  const chat: SavedChat = {
    id,
    title: old?.title ?? messages[0].content.slice(0, 60),
    createdAt: old?.createdAt ?? now,
    updatedAt: now,
    month,
    messages,
  };
  await kvPut(key(id), JSON.stringify(chat, null, 2));
}

export async function deleteChat(id: string): Promise<void> {
  if (isChatId(id)) await kvDelete(key(id));
}

/** O que a lista de conversas mostra de cada uma. */
export const chatItem = (c: SavedChat) => ({
  id: c.id,
  title: c.title,
  info: `${new Date(c.updatedAt).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" })}, sobre ${monthLabel(c.month)}`,
});
