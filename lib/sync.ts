import "server-only";
import { today } from "./analytics";
import { kvRepack, kvRequest } from "./kv";
import { pluggy } from "./pluggy";
import { tenant } from "./tenant";
import { keepHistory } from "./merge";
import { movedTransactions, reconnect } from "./reconnect";
import { importFolder, moveAccounts, moveTransactions, readArchive, readRawSnapshot, readSyncState, recordHistory, writeArchive, writeSnapshot, writeSyncState } from "./store";
import type { Item, Snapshot } from "./types";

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
 * Com ifChanged (sincronizações automáticas), se nenhum banco renovou desde a última busca completa de hoje, só anota que
 * conferiu e devolve null: não lê nem regrava o snapshot.
 */
export async function syncAll(): Promise<Snapshot>;
export async function syncAll(opts: { ifChanged: boolean }): Promise<Snapshot | null>;
export async function syncAll({ ifChanged = false } = {}): Promise<Snapshot | null> {
  // Uma por vez por tenant: o botão, a abertura da página e o timer podem coincidir.
  const t = await tenant();
  const now = running.get(t);
  // Quem pediu a busca completa não aceita o "sem novidade" de uma automática que já estava andando.
  if (now && (ifChanged || !now.ifChanged)) return now.p;
  if (now) await now.p.catch(() => null);
  const p = kvRequest(() => doSync(ifChanged)).finally(() => { if (running.get(t)?.p === p) running.delete(t); });
  running.set(t, { p, ifChanged });
  return p;
}
const running = new Map<string, { p: Promise<Snapshot | null>; ifChanged: boolean }>();

/** O estado dos bancos na Pluggy: muda quando um deles renova, entra, sai ou dá erro. */
const itemsState = (items: Item[]) =>
  JSON.stringify(items.map((i) => [i.id, i.status, i.executionStatus, i.updatedAt, i.lastUpdatedAt]).sort((a, b) => String(a[0]).localeCompare(String(b[0]))));

async function doSync(ifChanged: boolean): Promise<Snapshot | null> {
  const { client, itemIds: ids } = await pluggy();
  if (ids.length === 0) throw new Error("Conecte ao menos um banco em Minha conta.");

  const months = Number(process.env.SYNC_MONTHS ?? 12);
  const from = new Date();
  from.setMonth(from.getMonth() - months);
  const dateFrom = from.toISOString().slice(0, 10);

  const startedAt = new Date().toISOString();
  const found = new Map<string, Item | Error>();
  await Promise.all(ids.map(async (id) => found.set(id, await client.fetchItem(id).catch((e) => new Error(msg(e))))));
  const all = [...found.values()].filter((x): x is Item => !(x instanceof Error));
  const items = all.length === ids.length ? itemsState(all) : undefined; // faltou algum: não dá para dizer que nada mudou
  // Uma busca completa por dia acontece sempre: é ela que grava o patrimônio do dia e pega correções sem renovação.
  if (ifChanged && items) {
    const last = await readSyncState().catch(() => null);
    if (last?.day === today() && last.items === items) {
      await writeSyncState({ ...last, checkedAt: startedAt });
      return null;
    }
  }

  const old = await readRawSnapshot();
  // Falha em dado essencial: não grava, para não trocar dados bons por incompletos.
  let incomplete = false;
  let afterwards: (() => Promise<void>) | null = null;
  let snap: Snapshot = {
    syncedAt: startedAt,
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
    const item = found.get(id)!;
    if (item instanceof Error) {
      snap.errors.push(`Item ${id}: ${item.message}`);
      incomplete = true;
      continue;
    }
    snap.items.push(item);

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
  if (old) {
    const ids = (x: Snapshot) => new Set(x.accounts.map((a) => a.id));
    const before = ids(old), now = ids(snap);
    let past = old;
    let back = new Set<string>();
    // Conta que saiu ou entrou: guarda o histórico da que saiu e devolve o da que voltou.
    if ([...before].some((id) => !now.has(id)) || [...now].some((id) => !before.has(id))) {
      const r = reconnect(old, await readArchive(), snap);
      ({ past, back } = r);
      if (r.safe.accounts.length) await writeArchive(r.safe);
      await moveAccounts(r.moved);
      if (r.safe.accounts.length > r.archive.accounts.length) afterwards = () => writeArchive(r.archive.accounts.length ? r.archive : null);
    }
    await moveTransactions(movedTransactions(past, snap));
    snap = keepHistory(past, snap, dateFrom, back);
  }
  await writeSnapshot(snap);
  await afterwards?.().catch((e) => console.error("Contas guardadas:", msg(e)));
  // Os dados já foram salvos: falhar no histórico não pode parecer falha da sincronização.
  await recordHistory(snap).catch((e) => console.error("Histórico:", msg(e)));
  // Com erro parcial não guarda o estado: a próxima automática tenta tudo de novo.
  await writeSyncState({ checkedAt: startedAt, ...(!snap.errors.length && { day: today(), items }) }).catch((e) => console.error("Estado da sincronização:", msg(e)));
  await kvRepack("ofx.json").catch((e) => console.error("Compactar extratos:", msg(e)));
  await importFolder().catch((e) => snap.errors.push(`Extratos da pasta: ${msg(e)}`));
  return snap;
}
