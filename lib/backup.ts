import { gunzipSync } from "node:zlib";
import { openWith, unlockVault, type Vault } from "./keywrap";
import { packed } from "./pack";

/**
 * Confere o arquivo de "Exportar meus dados" antes de restaurar. Puro (sem banco nem Next) para poder ser testado sozinho.
 * Só entra o que está na lista abaixo e com o formato certo: o arquivo vem de fora e as telas confiam no que está gravado.
 * Ficam de fora o que é do aparelho ou do servidor: avisos push, cota da IA, avisos já enviados, credenciais e cofre.
 */
type Check = (v: unknown) => boolean;
type Obj = Record<string, unknown>;

const obj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const text: Check = (v) => typeof v === "string";
const num: Check = (v) => typeof v === "number" && Number.isFinite(v);
const list = (one: Check): Check => (v) => Array.isArray(v) && v.every(one);
const map = (one: Check): Check => (v) => obj(v) && Object.values(v).every(one);
/** Objeto com estes campos; os que não estão aqui passam. */
const shape = (fields: Record<string, Check>): Check => (v) => obj(v) && Object.entries(fields).every(([k, ok]) => ok(v[k]));
const maybe = (one: Check): Check => (v) => v === undefined || v === null || one(v);
const date: Check = (v) => typeof v === "string" && !Number.isNaN(Date.parse(v));

const account = shape({ id: text, type: text, balance: maybe(num) });
const transaction = shape({ id: text, accountId: text, date, amount: num, amountInAccountCurrency: maybe(num), description: maybe(text) });
const bills = map(list(shape({ id: text, dueDate: date, totalAmount: num, payments: list(shape({ amount: num })), financeCharges: list(obj) })));

const KNOWN: Record<string, Check> = {
  "snapshot.json": shape({
    syncedAt: date, items: list(obj), accounts: list(account), transactions: list(transaction), bills,
    investments: list(obj), loans: list(obj), categories: list(obj), errors: list(text), since: maybe(map(text)),
  }),
  "archive.json": shape({ accounts: list(account), transactions: list(transaction), bills }),
  "rules.json": shape({ overrides: map(text), rules: list(shape({ id: text, match: text, category: text })) }),
  "owners.json": shape({ overrides: map(text), rules: list(shape({ match: text, owner: text })) }),
  "people.json": shape({ people: list(shape({ id: text, name: text, cards: list(text) })) }),
  "cards.json": map((v) => text(v) || obj(v)),
  "keywords.json": obj,
  "categories.json": list(obj),
  "investment-groups.json": shape({ rules: list(obj), overrides: obj }),
  "ofx.json": list(shape({ account: text, start: date, end: date, txs: list(shape({ id: text, date, amount: num, memo: text })) })),
  "own.json": obj,
  "recurring.json": obj,
  "budgets.json": shape({ category: map(num), card: map(num) }),
  "goals.json": list(shape({ id: text, name: text, target: num, saved: num })),
  "alerts.json": list(text),
  "summaries.json": map(shape({ text, createdAt: text })),
  "history.json": map(obj),
  "pluggy.items": shape({ add: list(text), del: list(text) }),
};
const CHAT = /^chats\/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.json$/;
const chat = shape({ id: text, title: text, updatedAt: date, month: text, messages: list(shape({ role: text, content: text })) });
const checkOf = (key: string) => (CHAT.test(key) ? chat : Object.hasOwn(KNOWN, key) ? KNOWN[key] : undefined);

export type Backup = { exportedAt: string; data: Record<string, unknown> };
const BAD = "Este arquivo não é uma cópia feita pelo \"Exportar meus dados\".";

/** O que dá para restaurar do arquivo. Lança se não for uma cópia, ou se alguma parte conhecida estiver estragada (nada é restaurado pela metade). */
export function parseBackup(raw: string): Backup {
  let file: unknown;
  try {
    file = JSON.parse(raw);
  } catch {
    throw new Error(BAD);
  }
  if (!obj(file) || !date(file.exportedAt) || !obj(file.data)) throw new Error(BAD);
  const data: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(file.data)) {
    const ok = checkOf(key);
    if (!ok) continue;
    if (!ok(value)) throw new Error(`A cópia está incompleta ou foi alterada (${key}). Nada foi mudado.`);
    data[key] = value;
  }
  if (!Object.keys(data).length) throw new Error(BAD);
  return { exportedAt: file.exportedAt as string, data };
}

const MAX = 64 * 1024 * 1024;

/** Marca do arquivo da cópia por e-mail (lib/mailBackup.ts): os valores vão trancados, junto com o cofre que os abre. */
export const FORMAT = "financa-open-trancada";
const locked = shape({ exportedAt: date, vault: shape({ saltP: text, wrapP: text, saltR: text, wrapR: text }), rows: map(text) });

/** Abre a cópia trancada com a senha (ou o código de recuperação) da época e devolve o texto da cópia comum. */
export async function openLocked(file: unknown, secret: string): Promise<string> {
  if (!locked(file)) throw new Error("Este arquivo não é uma cópia do app.");
  const { exportedAt, vault, rows } = file as { exportedAt: string; vault: Vault; rows: Record<string, string> };
  const dk = (await unlockVault(vault, secret, "password")) ?? (await unlockVault(vault, secret, "recovery"));
  if (!dk) throw new Error("Senha ou código errado. Vale a senha que você usava quando a cópia foi feita.");
  const data: Record<string, unknown> = {};
  let room = MAX;
  for (const [key, sealed] of Object.entries(rows)) {
    if (!checkOf(key)) continue;
    try {
      const b = openWith(dk, sealed);
      const plain = packed(b) ? gunzipSync(b, { maxOutputLength: room }) : b;
      room -= plain.length;
      data[key] = JSON.parse(plain.toString("utf8"));
    } catch {
      throw new Error(`A cópia está incompleta ou foi alterada (${key}). Nada foi mudado.`);
    }
  }
  return JSON.stringify({ exportedAt, data });
}

/** O navegador manda compactado, para caber no limite de envio do servidor. */
export function unzipBackup(body: Buffer): string {
  try {
    return gunzipSync(body, { maxOutputLength: MAX }).toString("utf8");
  } catch {
    throw new Error("Não consegui abrir o arquivo (estragado ou grande demais).");
  }
}
