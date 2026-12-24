import { appTz, cardIds, countedTx, isExpense, today } from "./analytics";
import { ruleKey } from "./rules";
import type { Snapshot, Transaction } from "./types";

const day = (d: unknown) => String(d).slice(0, 10);
const DAY = 86400000;
const toKey = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const addDays = (d: string, n: number) => toKey(Date.parse(d) + n * DAY);

/** Mesmo dia, n meses depois; dia 31 vira o último dia do mês. */
export function plusMonths(d: string, n: number): string {
  const [y, m, dd] = d.split("-").map(Number);
  const last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate();
  return toKey(Date.UTC(y, m - 1 + n, Math.min(dd, last)));
}

export const isInstallment = (t: Transaction) =>
  (t.creditCardMetadata?.totalInstallments ?? 1) > 1 || /\b\d{1,2}\/\d{1,2}\b/.test(t.description ?? "");

/** O que o usuário disse, por ruleKey. last: última cobrança que existia quando ele marcou como cancelada. */
export type RecurringMarks = Record<string, { status: "cancelada" | "ignorar"; name: string; last: string }>;

/** Até que dia (local) o banco desta conta já mandou dados. */
function dataUntil(s: Snapshot, accountId: string): string {
  const item = s.accounts.find((a) => a.id === accountId)?.itemId;
  const at = s.items?.find((i) => i.id === item)?.lastUpdatedAt;
  return at ? new Date(at).toLocaleDateString("sv-SE", { timeZone: appTz() }) : today();
}

/** As que ainda devem cobrar. */
export const subscriptions = (s: Snapshot) => recurring(s).filter((r) => r.state === "ativa");

/**
 * Cobranças que se repetem todo mês: mesma descrição, uma por mês, valor parecido.
 * "parada": passou mais de 5 dias do esperado, com dados do banco mais novos que isso, e não cobrou.
 * Parcelas ficam fora. Com só 2 cobranças, exige cartão e até 20% de diferença.
 */
export function recurring(s: Snapshot) {
  const cards = cardIds(s);
  const groups = new Map<string, Transaction[]>();
  for (const t of countedTx(s)) {
    const k = ruleKey(t);
    if (!k || !isExpense(t) || isInstallment(t) || s.recurring?.[k]?.status === "ignorar") continue;
    groups.set(k, [...(groups.get(k) ?? []), t]);
  }
  const out = [];
  for (const [key, txs] of groups) {
    txs.sort((a, b) => day(b.date).localeCompare(day(a.date)));
    const run = [txs[0]];
    for (const t of txs.slice(1)) {
      const after = run[run.length - 1];
      const gap = (Date.parse(day(after.date)) - Date.parse(day(t.date))) / DAY;
      const ratio = Math.abs(after.amount / t.amount);
      if (gap < 25 || gap > 36 || ratio < 0.6 || ratio > 1.67) break;
      run.push(t);
    }
    const [last, before] = run;
    if (!before) continue;
    const amount = Math.abs(last.amount);
    const previous = Math.abs(before.amount);
    if (run.length === 2 && !(cards.has(last.accountId) && Math.abs(amount / previous - 1) <= 0.2)) continue;
    const next = plusMonths(day(last.date), 1);
    if (next < addDays(today(), -45)) continue; // acabou faz tempo
    const mark = s.recurring?.[key];
    const state: "ativa" | "parada" | "cancelada" =
      mark && day(last.date) <= mark.last ? "cancelada" : addDays(next, 5) < dataUntil(s, last.accountId) ? "parada" : "ativa";
    out.push({
      key,
      state,
      name: last.merchant?.name || last.description,
      amount,
      previous,
      isNew: txs.length === 2,
      last: day(last.date),
      accountId: last.accountId,
      next,
      foreign: !!last.currencyCode && last.currencyCode !== "BRL",
      txIds: run.map((t) => t.id),
    });
  }
  return out.sort((a, b) => b.amount - a.amount);
}
