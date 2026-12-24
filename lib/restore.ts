import "server-only";
import { parseBackup } from "./backup";
import { kvDelete, kvGet, kvReplace } from "./kv";
import { SYNC_KEY } from "./shell";

/** O que havia antes da última restauração, para poder desfazer. null: a chave não existia. */
export const UNDO_KEY = "restore-undo.json";
type Undo = { at: string; data: Record<string, string | null> };

/**
 * Troca o que está na cópia; o que ela não traz fica como está. Grava tudo de uma vez (ou nada), junto com o que havia antes.
 * Zera o estado da sincronização para a próxima buscar nos bancos o que falta desde a data da cópia.
 */
export async function restore(raw: string): Promise<void> {
  const { data } = parseBackup(raw);
  await swap(Object.fromEntries(Object.entries(data).map(([k, v]) => [k, JSON.stringify(v)])));
}

/** Volta ao que havia antes da restauração. Também pode ser desfeito. */
export async function undoRestore(): Promise<void> {
  const saved = await kvGet(UNDO_KEY);
  if (!saved) throw new Error("Não há restauração para desfazer.");
  await swap((JSON.parse(saved) as Undo).data);
}

async function swap(next: Record<string, string | null>) {
  const data: Undo["data"] = {};
  for (const k of Object.keys(next)) data[k] = await kvGet(k);
  const undo: Undo = { at: new Date().toISOString(), data };
  await kvReplace({ ...next, [SYNC_KEY]: null, [UNDO_KEY]: JSON.stringify(undo) });
}

export const forgetUndo = () => kvDelete(UNDO_KEY);
