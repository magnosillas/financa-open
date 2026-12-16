import "server-only";
import { itemIds, pluggy } from "./pluggy";
import { keepHistory } from "./merge";
import { importFolder, readRawSnapshot, recordHistory, writeSnapshot } from "./store";
import type { Snapshot } from "./types";

async function allPages<T>(
  fetchPage: (page: number) => Promise<{ results: T[]; totalPages: number }>,
): Promise<T[]> {
  const out: T[] = [];
  let page = 1;
  for (;;) {
    const r = await fetchPage(page);
    out.push(...r.results);
    if (page >= (r.totalPages || 1)) break;
    page++;
  }
  return out;
}

function msg(e: unknown): string {
  if (e && typeof e === "object" && "message" in e) return String((e as Error).message);
  return String(e);
}

/**
 * Lê tudo da Pluggy para os items configurados e salva em data/snapshot.json.
 * Não pede pro banco atualizar: pega o que a Pluggy já coletou
 * (items de Open Finance sincronizam sozinhos periodicamente).
 */
export function syncAll(): Promise<Snapshot> {
  // Uma por vez: o botão, a abertura da página e o timer podem coincidir.
  g.syncing ??= doSync().finally(() => (g.syncing = undefined));
  return g.syncing;
}
const g = globalThis as { syncing?: Promise<Snapshot> };

async function doSync(): Promise<Snapshot> {
  const client = pluggy();
  const ids = itemIds();
  if (ids.length === 0) throw new Error("Configure PLUGGY_ITEM_IDS no .env.local");

  const months = Number(process.env.SYNC_MONTHS ?? 12);
  const from = new Date();
  from.setMonth(from.getMonth() - months);
  const dateFrom = from.toISOString().slice(0, 10);

  const old = await readRawSnapshot();
  // Falha em dado essencial: não grava, para não trocar dados bons por incompletos.
  let incomplete = false;
  let snap: Snapshot = {
    syncedAt: new Date().toISOString(),
    items: [],
    accounts: [],
    transactions: [],
    bills: {},
    investments: [],
    loans: [],
    categories: [],
    errors: [],
  };

  try {
    snap.categories = (await client.fetchCategories()).results;
  } catch (e) {
    snap.errors.push(`Categorias: ${msg(e)}`);
  }

  for (const id of ids) {
    try {
      snap.items.push(await client.fetchItem(id));
    } catch (e) {
      snap.errors.push(`Item ${id}: ${msg(e)}`);
      incomplete = true;
      continue;
    }

    try {
      const accounts = (await client.fetchAccounts(id)).results;
      snap.accounts.push(...accounts);
      for (const acc of accounts) {
        try {
          const txs = await client.fetchAllTransactions(acc.id, { dateFrom });
          snap.transactions.push(...txs);
        } catch (e) {
          snap.errors.push(`Transações de ${acc.name}: ${msg(e)}`);
          incomplete = true;
        }
        if (acc.type === "CREDIT") {
          try {
            snap.bills[acc.id] = await allPages((page) =>
              client.fetchCreditCardBills(acc.id, { page, pageSize: 100 }),
            );
          } catch (e) {
            snap.errors.push(`Faturas de ${acc.name}: ${msg(e)}`);
            incomplete = true;
          }
        }
      }
    } catch (e) {
      snap.errors.push(`Contas do item ${id}: ${msg(e)}`);
      incomplete = true;
    }

    try {
      snap.investments.push(
        ...(await allPages((page) =>
          client.fetchInvestments(id, undefined, { page, pageSize: 100 }),
        )),
      );
    } catch (e) {
      snap.errors.push(`Investimentos do item ${id}: ${msg(e)}`);
      snap.investments.push(...(old?.investments ?? []).filter((i) => i.itemId === id));
    }

    try {
      snap.loans.push(
        ...(await allPages((page) => client.fetchLoans(id, { page, pageSize: 100 }))),
      );
    } catch (e) {
      snap.errors.push(`Empréstimos do item ${id}: ${msg(e)}`);
      snap.loans.push(...(old?.loans ?? []).filter((l) => l.itemId === id));
    }
  }

  if (incomplete && old) throw new Error(`Não atualizei; mantive os dados anteriores. ${snap.errors[0]}`);
  if (old) snap = keepHistory(old, snap, dateFrom);
  await writeSnapshot(snap);
  // Os dados já foram salvos: falhar no histórico não pode parecer falha da sincronização.
  await recordHistory(snap).catch((e) => console.error("Histórico:", msg(e)));
  await importFolder().catch((e) => snap.errors.push(`Extratos da pasta: ${msg(e)}`));
  return snap;
}
