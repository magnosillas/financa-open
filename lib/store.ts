import "server-only";
import { promises as fs } from "node:fs";
import path from "node:path";
import { DATA_DIR } from "./config";
import { overview, today } from "./analytics";
import { GROUPS, type Group, type Words } from "./categories";
import defaultWords from "./keywords.json";
import { mergeStatements, setAccounts, parseOfx, type Statement } from "./ofx";
import { applyRules, assignGroups, type Rules } from "./rules";
import { assignOwners, type Owners } from "./owners";
import { ALONE, checkPeople, isSplit, ownersIn, ownersOut, withOwners, type People } from "./people";
import type { RecurringMarks } from "./recurring";
import type { Budgets } from "./budgets";
import type { Cards, Snapshot } from "./types";

export async function readSnapshot(): Promise<Snapshot | null> {
  const [rules, custom, marks, owners, cards, words, statements, people] =
    await Promise.all([readRules(), readCustomGroups(), readRecurring(), readOwners(), readCards(), readWords(), readStatements(), readPeople()]);
  const split = isSplit(people);
  try {
    const s = JSON.parse(await fs.readFile(dataFile("snapshot.json"), "utf8")) as Snapshot;
    // Compra internacional vem em amount na moeda original; o app inteiro soma em reais.
    inReais(s);
    mergeStatements(s, statements);
    assignOwners(s, split ? owners : { overrides: {}, rules: [] }, cards); // antes das regras: elas podem valer só para um cartão
    if (!split) for (const t of s.transactions) delete t.owner, delete t.ownerWhy, delete t.ownerOpen, delete t.ownerHint;
    applyRules(s.transactions, rules);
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

const dataFile = (name: string) => path.join(DATA_DIR, name);

async function readJson<T>(name: string, empty: T): Promise<T> {
  try {
    return JSON.parse(await fs.readFile(dataFile(name), "utf8")) as T;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return empty;
    throw e; // arquivo corrompido: não apaga o que o usuário salvou gravando por cima
  }
}

async function writeJson(name: string, value: unknown): Promise<void> {
  const tmp = dataFile(name) + ".tmp";
  await fs.writeFile(tmp, JSON.stringify(value, null, 2));
  await fs.rename(tmp, dataFile(name));
}

export async function writeSnapshot(s: Snapshot): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const tmp = dataFile("snapshot.json") + ".tmp";
  await fs.writeFile(tmp, JSON.stringify(s));
  await fs.rename(tmp, dataFile("snapshot.json"));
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

export const readRecurring = () => readJson<RecurringMarks>("recurring.json", {});
export const writeRecurring = (m: RecurringMarks) => writeJson("recurring.json", m);

/** Avisos dispensados, por id. */
export const readDismissed = () => readJson<string[]>("alerts.json", []);
export const writeDismissed = (ids: string[]) => writeJson("alerts.json", ids);

/** Resumos da IA, por "mês:escopo". */
export type Summaries = Record<string, { text: string; createdAt: string }>;
export const readSummaries = () => readJson<Summaries>("summaries.json", {});
export const writeSummaries = (s: Summaries) => writeJson("summaries.json", s);

/** Patrimônio por dia (YYYY-MM-DD); o último valor do dia vence. */
export type History = Record<string, ReturnType<typeof overview>>;
export const readHistory = () => readJson<History>("history.json", {});
export async function recordHistory(s: Snapshot): Promise<void> {
  await writeJson("history.json", { ...(await readHistory()), [today()]: overview(s) });
}

/** Categorias criadas pelo usuário. */
export const readCustomGroups = () => readJson<Group[]>("categories.json", []);
export const writeCustomGroups = (g: Group[]) => writeJson("categories.json", g);
