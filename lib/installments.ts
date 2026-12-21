import { isFuture, monthKey, txName } from "./analytics";
import type { Transaction } from "./types";

export const near = (a: number, b: number, slack: number) => Math.abs(a - b) <= slack;
const key = (t: Transaction) => txName(t).toLowerCase();

/** Mês em que a compra parcelada começou, contando para trás a partir desta parcela. */
function startMonth(t: Transaction): number {
  const [y, m] = monthKey(t.date).split("-").map(Number);
  return y * 12 + m - t.creditCardMetadata!.installmentNumber!;
}
export const sameSeries = (a: Transaction, b: Transaction) =>
  a.accountId === b.accountId &&
  a.creditCardMetadata!.totalInstallments === b.creditCardMetadata!.totalInstallments &&
  // O código da compra, quando os dois têm, decide sozinho.
  (a.purchaseId && b.purchaseId ? a.purchaseId === b.purchaseId : looksSame(a, b));
const looksSame = (a: Transaction, b: Transaction) =>
  key(a) === key(b) &&
  near(a.amount, b.amount, 0.05) && // a primeira parcela leva os centavos que sobram
  (startMonth(a) === startMonth(b) || (!!a.creditCardMetadata!.purchaseDate && String(a.creditCardMetadata!.purchaseDate) === String(b.creditCardMetadata!.purchaseDate)) || anticipated(a, b));
/** Parcelas antecipadas caem todas no mesmo dia, com números diferentes, então o mês de início não serve: parcelas diferentes quase na mesma data são da mesma compra. */
const anticipated = (a: Transaction, b: Transaction) =>
  a.creditCardMetadata!.installmentNumber !== b.creditCardMetadata!.installmentNumber && Math.abs(Date.parse(String(a.date)) - Date.parse(String(b.date))) <= 2 * 864e5;

/** Junta o que é da mesma compra: pelo código do banco (compra, parcelas, IOF e estorno) ou pela sequência das parcelas. */
export function linkPurchases(txs: Transaction[]): Map<Transaction, Transaction[]> {
  const part = (t: Transaction) => t.type === "DEBIT" && (t.creditCardMetadata?.totalInstallments ?? 1) > 1 && !!t.creditCardMetadata?.installmentNumber;
  const groups = new Map<Transaction, Transaction[]>();
  const byId = new Map<string, Transaction[]>();
  const series: Transaction[] = [];
  // Quem tem código primeiro, para as parcelas sem código entrarem no grupo certo.
  for (const t of [...txs].sort((a, b) => Number(!!b.purchaseId) - Number(!!a.purchaseId))) {
    const like = part(t) ? series.find((x) => sameSeries(x, t)) : undefined;
    const g = (t.purchaseId && byId.get(t.purchaseId)) || (like && groups.get(like)) || [];
    g.push(t);
    groups.set(t, g);
    if (t.purchaseId) byId.set(t.purchaseId, g);
    if (part(t)) series.push(t);
  }
  return groups;
}

/**
 * A compra inteira por trás de uma parcela. O banco não manda o valor total: soma as parcelas conhecidas e
 * completa as que faltam com o valor desta (exact = não faltou nenhuma). launched = quantas já caíram no cartão.
 */
export function purchaseOf(t: Transaction, txs: Transaction[]) {
  const count = t.creditCardMetadata?.totalInstallments ?? 1;
  if (count < 2 || !t.creditCardMetadata?.installmentNumber || t.type !== "DEBIT") return null;
  const parts = new Map<number, Transaction>();
  for (const x of txs) if (x.type === "DEBIT" && x.creditCardMetadata?.installmentNumber && sameSeries(x, t)) parts.set(x.creditCardMetadata.installmentNumber, x);
  parts.set(t.creditCardMetadata.installmentNumber, t);
  const fallen = [...parts].filter(([, x]) => !isFuture(x)).map(([n]) => n);
  const launched = fallen.length ? Math.max(...fallen) : Math.min(...parts.keys()) - 1;
  const value = (n: number) => parts.get(n)?.amount ?? t.amount;
  const sum = (from: number) => Array.from({ length: count - from }, (_, k) => value(from + k + 1)).reduce((a, b) => a + b, 0);
  const dates = [...parts.values()].flatMap((x) => (x.creditCardMetadata!.purchaseDate ? [String(x.creditCardMetadata!.purchaseDate).slice(0, 10)] : []));
  return { count, launched, total: sum(0), left: sum(launched), exact: parts.size === count, date: dates.sort()[0] ?? null };
}
