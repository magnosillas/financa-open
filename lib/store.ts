import "server-only";
import { promises as fs } from "node:fs";
import path from "node:path";
import { DATA_DIR } from "./config";
import { kvDelete, kvGet, kvPrefetch, kvPut, kvRequest } from "./kv";
import { overview, today } from "./analytics";
import { GROUPS, type Group, type Words } from "./categories";
import defaultWords from "./keywords.json";
import { mergeStatements, setAccounts, parseOfx, type Statement } from "./ofx";
import { applyRules, assignGroups, type Rules } from "./rules";
import { markTransfers, type Own } from "./transfers";
import { assignOwners, type Owners } from "./owners";
import { ALONE, checkPeople, isSplit, ownersIn, ownersOut, withOwners, type People } from "./people";
import type { RecurringMarks } from "./recurring";
import type { Budgets } from "./budgets";
import type { Goal } from "./goals";
import { EMPTY, moveMarks, type Archive } from "./reconnect";
import type { InvestGroupRules } from "./portfolio";
import type { Cards, Snapshot } from "./types";

/** Tudo o que entra na leitura do snapshot: vem numa só consulta ao banco. */
export const SNAPSHOT_KEYS = [
  "snapshot.json", "rules.json", "categories.json", "recurring.json", "owners.json", "cards.json", "keywords.json",
  "ofx.json", "people.json", "own.json",
];

export const readSnapshot = (): Promise<Snapshot | null> => kvRequest(loadSnapshot);
async function loadSnapshot(): Promise<Snapshot | null> {
  await kvPrefetch(SNAPSHOT_KEYS);
  const [rules, custom, marks, owners, cards, words, statements, people] =
    await Promise.all([readRules(), readCustomGroups(), readRecurring(), readOwners(), readCards(), readWords(), readStatements(), readPeople()]);
  const split = isSplit(people);
  try {
    const raw = await kvGet("snapshot.json");
    if (!raw) return null;
    const s = JSON.parse(raw) as Snapshot;
    // Compra internacional vem em amount na moeda original; o app inteiro soma em reais.
    inReais(s);
    mergeStatements(s, statements);
    assignOwners(s, split ? owners : { overrides: {}, rules: [] }, cards); // antes das regras: elas podem valer só para um cartão
    if (!split) for (const t of s.transactions) delete t.owner, delete t.ownerWhy, delete t.ownerOpen, delete t.ownerHint;
    applyRules(s.transactions, rules);
    markTransfers(s, await readJson<Own>("own.json", { match: [] }));
    assignGroups(s.transactions, words);
    s.groups = [...GROUPS, ...custom];
    s.recurring = marks;
    return s;
  } catch {
    return null;
  }
}

const inReais = (s: Snapshot) => {
  for (const t of s.transactions) t.amount = t.amountInAccountCurrency ?? t.amount;
};

export const readWords = () => readJson<Words>("keywords.json", defaultWords);
export const writeWords = (w: Words) => writeJson("keywords.json", w);

/** Exceções de como agrupar as aplicações (ver portfolio.ts). */
export const readInvestGroups = () => readJson<InvestGroupRules>("investment-groups.json", { rules: [], overrides: {} });

/** Extratos importados. Ficam à parte do snapshot: a sincronização não mexe neles e nada é gravado por cima do banco. */
export const readStatements = () => readJson<Statement[]>("ofx.json", []);

/** Importar de novo o mesmo período troca o que havia dele. Devolve quantos arquivos entraram. */
export async function importOfx(files: Uint8Array[]): Promise<number> {
  const s = await readRawSnapshot();
  if (!s) throw new Error("Sincronize os bancos antes de importar.");
  inReais(s);
  const all = new Map((await readStatements()).map((x) => [statementKey(x), x]));
  for (const bytes of files) {
    const st = parseOfx(decode(bytes));
    all.set(statementKey(st), st);
  }
  const list = [...all.values()];
  setAccounts(s, list);
  const lost = list.find((x) => !x.accountId);
  if (lost) throw new Error(`Não reconheci de qual conta é o extrato de ${lost.start} a ${lost.end}.`);
  await writeJson("ofx.json", list.sort((a, b) => a.start.localeCompare(b.start)));
  return files.length;
}
const statementKey = (x: Statement) => [x.account, x.start, x.end].join("|");
const decode = (b: Uint8Array) => {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(b);
  } catch {
    return new TextDecoder("windows-1252").decode(b);
  }
};

/** Importa todo .ofx que estiver em data/import/ofx. */
export async function importFolder(): Promise<number> {
  const dir = path.join(DATA_DIR, "import", "ofx");
  const names = await fs.readdir(dir).catch(() => [] as string[]);
  const files = await Promise.all(names.filter((n) => /\.ofx$/i.test(n)).map((n) => fs.readFile(path.join(dir, n))));
  return files.length ? importOfx(files) : 0;
}

/** O arquivo como foi gravado, sem regras nem conversão. Corrompido dá erro, para a sincronização não apagar o histórico. */
export const readRawSnapshot = () => readJson<Snapshot | null>("snapshot.json", null);

async function readJson<T>(name: string, empty: T): Promise<T> {
  const raw = await kvGet(name);
  return raw === null ? empty : (JSON.parse(raw) as T); // corrompido dá erro: não apaga o que o usuário salvou gravando por cima
}

const writeJson = (name: string, value: unknown) => kvPut(name, JSON.stringify(value, null, 2));

export const writeSnapshot = (s: Snapshot) => kvPut("snapshot.json", JSON.stringify(s));

/** Histórico das contas que saíram, à espera de voltarem (lib/reconnect.ts). */
export const readArchive = () => readJson<Archive>("archive.json", EMPTY);
export const writeArchive = (a: Archive | null) => (a ? kvPut("archive.json", JSON.stringify(a)) : kvDelete("archive.json"));

/** A conta voltou com outro id: os extratos importados dela passam para o novo. */
export async function moveAccounts(moved: Map<string, string>): Promise<void> {
  if (!moved.size) return;
  const all = await readStatements();
  if (!all.some((x) => x.accountId && moved.has(x.accountId))) return;
  await writeJson("ofx.json", all.map((x) => (x.accountId && moved.has(x.accountId) ? { ...x, accountId: moved.get(x.accountId) } : x)));
}
/** Lançamentos que trocaram de id: a categoria e o dono marcados neles vão junto. */
export async function moveTransactions(ids: Map<string, string>): Promise<void> {
  if (!ids.size) return;
  const rules = await readRules();
  const category = moveMarks(rules.overrides, ids);
  if (category) await writeRules({ ...rules, overrides: category });
  const owners = await readJson<Owners>("owners.json", { overrides: {}, rules: [] });
  const owner = moveMarks(owners.overrides, ids);
  if (owner) await writeJson("owners.json", { ...owners, overrides: owner });
}

export const readPeople = () => readJson<People>("people.json", ALONE);
export const writePeople = async (p: People) => writeJson("people.json", checkPeople(p));

export const readCards = async () => withOwners(await readPeople(), await readNames());
async function readNames(): Promise<Cards> {
  const raw = await readJson<Record<string, string | Cards[string]>>("cards.json", {});
  // Formato antigo: só o apelido, como texto.
  return Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, typeof v === "string" ? { name: v } : v]));
}
export async function writeCard(last4: string, name: string): Promise<void> {
  await writeJson("cards.json", { ...(await readNames()), [last4]: { name } });
}

export const readRules = () => readJson<Rules>("rules.json", { overrides: {}, rules: [] });
export const writeRules = (r: Rules) => writeJson("rules.json", r);

export const readBudgets = () => readJson<Budgets>("budgets.json", { category: {}, card: {} });
export const writeBudgets = (b: Budgets) => writeJson("budgets.json", b);

export const readOwners = async () => ownersIn(await readPeople(), await readJson<Owners>("owners.json", { overrides: {}, rules: [] }));
export const writeOwners = async (o: Owners) => writeJson("owners.json", ownersOut(await readPeople(), o));

export const readGoals = () => readJson<Goal[]>("goals.json", []);
export const writeGoals = (g: Goal[]) => writeJson("goals.json", g);

export const readRecurring = () => readJson<RecurringMarks>("recurring.json", {});
export const writeRecurring = (m: RecurringMarks) => writeJson("recurring.json", m);

/** Avisos dispensados, por id. */
export const readDismissed = () => readJson<string[]>("alerts.json", []);
export const writeDismissed = (ids: string[]) => writeJson("alerts.json", ids);

/** Resumos da IA, por "mês:escopo". */
export type Summaries = Record<string, { text: string; createdAt: string }>;
export const readSummaries = () => readJson<Summaries>("summaries.json", {});
export const writeSummaries = (s: Summaries) => writeJson("summaries.json", s);

/** Última conferência com a Pluggy. checkedAt: quando; day e items: o dia e o estado dos bancos na última busca completa (ver sync.ts). */
export type SyncState = { checkedAt: string; day?: string; items?: string };
export const readSyncState = () => readJson<SyncState | null>("sync.json", null);
export const writeSyncState = (s: SyncState) => writeJson("sync.json", s);

/** Patrimônio por dia (YYYY-MM-DD); o último valor do dia vence. */
export type History = Record<string, ReturnType<typeof overview>>;
export const readHistory = () => readJson<History>("history.json", {});
export async function recordHistory(s: Snapshot): Promise<void> {
  await writeJson("history.json", { ...(await readHistory()), [today()]: overview(s) });
}

/** Categorias criadas pelo usuário. */
export const readCustomGroups = () => readJson<Group[]>("categories.json", []);
export const writeCustomGroups = (g: Group[]) => writeJson("categories.json", g);
