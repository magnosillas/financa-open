import { addMonths, isExpense, isFuture, monthKey, monthly, today } from "./analytics";
import { isInstallment, recurring as findRecurring } from "./recurring";
import type { Snapshot } from "./types";

const daysIn = (month: string) => new Date(Number(month.slice(0, 4)), Number(month.slice(5)), 0).getDate();

/** Previsão do mês atual: já gasto + parcelas que ainda caem + recorrentes não cobrados + estimativa do resto do mês. */
export function forecast(s: Snapshot) {
  const month = today().slice(0, 7);
  const totals = new Map(monthly(s, 1000).map((m) => [m.month, m.expense]));
  const subs = findRecurring(s);
  const expenses = s.transactions.filter(isExpense);
  const sum = (txs: typeof expenses) => txs.reduce((x, t) => x + Math.abs(t.amount), 0);

  const spent = totals.get(month) ?? 0;
  const installments = sum(expenses.filter((t) => monthKey(t.date) === month && isFuture(t)));
  const recurring = subs.filter((x) => x.state === "ativa" && monthKey(x.next) <= month).reduce((x, r) => x + r.amount, 0);

  // Estimativa do resto do mês: o que sobra dos 3 últimos meses sem parcelas e recorrentes, que já foram contados acima.
  const past = [-3, -2, -1].map((n) => addMonths(month, n)).filter((m) => totals.has(m));
  const fixed = new Set(subs.flatMap((x) => x.txIds));
  const variable = past.reduce(
    (x, m) => x + totals.get(m)! - sum(expenses.filter((t) => monthKey(t.date) === m && (isInstallment(t) || fixed.has(t.id)))),
    0,
  );
  const perDay = past.length ? Math.max(0, variable) / past.reduce((x, m) => x + daysIn(m), 0) : 0;
  const daysLeft = daysIn(month) - Number(today().slice(8));
  const daily = perDay * daysLeft;
  return { month, spent, installments, recurring, perDay, daysLeft, daily, total: spent + installments + recurring + daily, last: totals.get(addMonths(month, -1)) ?? 0 };
}
