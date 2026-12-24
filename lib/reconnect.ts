import type { Account, Snapshot, Transaction } from "./types";

/**
 * Conta que some da Pluggy e volta: quem remove e conecta o banco de novo recebe outro id de conta e de transação.
 * Aqui se descobre qual conta nova é qual conta antiga, para levar o histórico e o que o usuário marcou compra a compra.
 */

/** O que se guarda de uma conta que saiu (archive.json), à espera de ela voltar. Fora das telas e das somas. */
export type Archive = Pick<Snapshot, "accounts" | "transactions" | "bills">;
export const EMPTY: Archive = { accounts: [], transactions: [], bills: {} };

const day = (d: unknown) => String(d instanceof Date ? d.toISOString() : d).slice(0, 10);
const digits = (v: unknown) => String(v ?? "").replace(/\D/g, "");
const plain = (v: unknown) => String(v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

/** O mesmo lançamento visto por outro id: dia, sentido, valor, descrição e parcela. */
const same = (t: Transaction, accountId: string) =>
  [accountId, day(t.date), t.type, t.amount, plain(t.description), t.creditCardMetadata?.installmentNumber ?? ""].join("|");

/**
 * Mesma conta: mesmo id, ou mesmo tipo, número e nome. No cartão o número é só o final, então o nome tem de bater.
 * Se as duas têm lançamentos no mesmo período e nenhum coincide, não é a mesma.
 */
function isSame(a: Account, b: Account, old: Transaction[], fresh: Transaction[]): boolean {
  if (a.id === b.id) return true;
  const n = digits(a.number);
  if (a.type !== b.type || a.subtype !== b.subtype || !n || n !== digits(b.number)) return false;
  const names = (x: Account) => [x.name, x.marketingName].map(plain).filter(Boolean);
  if (!names(a).some((x) => names(b).includes(x))) return false;
  const theirs = fresh.filter((t) => t.accountId === b.id);
  const first = theirs.map((t) => day(t.date)).sort()[0];
  const last = old.filter((t) => t.accountId === a.id).map((t) => day(t.date)).sort().at(-1);
  if (!first || !last) return true;
  const mine = old.filter((t) => t.accountId === a.id && day(t.date) >= first);
  if (mine.length < 5 || theirs.filter((t) => day(t.date) <= last).length < 5) return true; // pouco para comparar
  const seen = new Set(theirs.map((t) => same(t, "")));
  return mine.some((t) => seen.has(same(t, "")));
}

/**
 * Junta o que havia (snapshot e arquivo) com as contas de agora.
 * past: o snapshot anterior já com os ids novos das contas que voltaram; archive: o que continua fora;
 * moved: conta antiga para conta nova; back: contas que voltaram (de `moved` ou do arquivo, com o mesmo id).
 */
export function reconnect(old: Snapshot, saved: Archive, fresh: Snapshot) {
  const now = new Set(fresh.accounts.map((a) => a.id));
  const before = new Set(old.accounts.map((a) => a.id));
  // O snapshot é mais novo que o arquivo: se a conta está nos dois, vale o dele.
  const kept = saved.accounts.filter((a) => !before.has(a.id));
  const keptIds = new Set(kept.map((a) => a.id));
  const pool: Archive = {
    accounts: [...old.accounts, ...kept],
    transactions: [...old.transactions, ...saved.transactions.filter((t) => keptIds.has(t.accountId))],
    bills: { ...Object.fromEntries(Object.entries(saved.bills).filter(([id]) => keptIds.has(id))), ...old.bills },
  };
  const waiting = pool.accounts.filter((a) => !now.has(a.id) || keptIds.has(a.id));
  const news = fresh.accounts.filter((a) => !before.has(a.id));
  const moved = new Map<string, string>();
  for (const b of news) {
    const found = waiting.filter((a) => isSame(a, b, pool.transactions, fresh.transactions));
    // Só sem dúvida: uma conta antiga para uma nova.
    if (found.length === 1 && !news.some((x) => x !== b && isSame(found[0], x, pool.transactions, fresh.transactions))) moved.set(found[0].id, b.id);
  }
  const target = (id: string) => moved.get(id) ?? (now.has(id) ? id : undefined);
  const out = (id: string) => target(id) === undefined;
  const past: Snapshot = {
    ...old,
    accounts: pool.accounts.flatMap((a) => (out(a.id) ? [] : [{ ...a, id: target(a.id)! }])),
    transactions: pool.transactions.flatMap((t) => (out(t.accountId) ? [] : [{ ...t, accountId: target(t.accountId)! }])),
    bills: Object.fromEntries(Object.entries(pool.bills).flatMap(([id, b]) => (out(id) ? [] : [[target(id)!, b]]))),
  };
  const archive: Archive = {
    accounts: pool.accounts.filter((a) => out(a.id)),
    transactions: pool.transactions.filter((t) => out(t.accountId)),
    bills: Object.fromEntries(Object.entries(pool.bills).filter(([id]) => out(id))),
  };
  // O que gravar antes do snapshot novo: também o que está voltando, para nada se perder se a gravação dele falhar.
  const ids = new Set(archive.accounts.map((a) => a.id));
  const extra = saved.accounts.filter((a) => !ids.has(a.id));
  const has = new Set(extra.map((a) => a.id));
  const safe: Archive = {
    accounts: [...archive.accounts, ...extra],
    transactions: [...archive.transactions, ...saved.transactions.filter((t) => has.has(t.accountId))],
    bills: { ...Object.fromEntries(Object.entries(saved.bills).filter(([id]) => has.has(id))), ...archive.bills },
  };
  return { past, archive, safe, moved, back: new Set(moved.values()) };
}

/** Lançamentos que trocaram de id entre o que havia e o que veio agora (id antigo para id novo). Iguais no mesmo dia casam na ordem. */
export function movedTransactions(past: Snapshot, fresh: Snapshot): Map<string, string> {
  const now = new Set(fresh.transactions.map((t) => t.id));
  const before = new Set(past.transactions.map((t) => t.id));
  const free = new Map<string, string[]>();
  for (const t of fresh.transactions) if (!before.has(t.id)) free.set(same(t, t.accountId), [...(free.get(same(t, t.accountId)) ?? []), t.id]);
  const out = new Map<string, string>();
  for (const t of past.transactions) {
    const id = now.has(t.id) ? undefined : free.get(same(t, t.accountId))?.shift();
    if (id) out.set(t.id, id);
  }
  return out;
}

/** As marcações por transação, também com os ids novos. As antigas ficam: se a gravação dos dados falhar, nada se perde. null se nada mudou. */
export function moveMarks(marks: Record<string, string>, ids: Map<string, string>): Record<string, string> | null {
  const add = Object.entries(marks).flatMap(([id, v]) => (ids.has(id) && marks[ids.get(id)!] === undefined ? [[ids.get(id)!, v]] : []));
  return add.length ? { ...marks, ...Object.fromEntries(add) } : null;
}
