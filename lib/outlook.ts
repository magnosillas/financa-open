import { addMonths, byCategory, cardIds, countedTx, isExpense, isFuture, isIncome, monthKey, monthly, today } from "./analytics";
import { agenda } from "./agenda";
import { groupId } from "./categories";
import { addDays, isInstallment, plusMonths, recurring } from "./recurring";
import { ruleKey } from "./rules";
import type { Budgets } from "./budgets";
import type { Snapshot, Transaction } from "./types";

const day = (d: unknown) => String(d).slice(0, 10);
export const daysIn = (month: string) => new Date(Number(month.slice(0, 4)), Number(month.slice(5)), 0).getDate();
const monthEnd = (month: string) => `${month}-${String(daysIn(month)).padStart(2, "0")}`;

/**
 * Entradas que se repetem todo mês (salário, aluguel recebido): mesma descrição, uma por mês, valor parecido.
 * "esperada": ainda não caiu neste mês e a data prevista é de hoje em diante e até o fim dele. Data que já passou sem a entrada chegar não é somada.
 * Precisa de pelo menos 2 meses seguidos; valores muito diferentes quebram a sequência.
 */
export function recurringIncome(s: Snapshot, now = today()) {
  const cards = cardIds(s);
  const groups = new Map<string, Transaction[]>();
  for (const t of countedTx(s)) {
    const k = ruleKey(t);
    if (!k || !isIncome(t, cards)) continue;
    groups.set(k, [...(groups.get(k) ?? []), t]);
  }
  const month = now.slice(0, 7);
  const out = [];
  for (const [key, txs] of groups) {
    txs.sort((a, b) => day(b.date).localeCompare(day(a.date)));
    const run = [txs[0]];
    for (const t of txs.slice(1)) {
      const after = run[run.length - 1];
      if (monthKey(t.date) === monthKey(after.date)) continue; // duas no mesmo mês: vale a mais recente
      const ratio = Math.abs(after.amount / t.amount);
      if (addMonths(monthKey(t.date), 1) !== monthKey(after.date) || ratio < 0.7 || ratio > 1.43) break;
      run.push(t);
    }
    if (run.length < 2) continue;
    const last = run[0];
    const next = plusMonths(day(last.date), 1);
    if (next < addDays(now, -45)) continue; // parou faz tempo
    const received = monthKey(last.date) === month;
    const expected = !received && next <= monthEnd(month) && next >= now;
    out.push({ key, name: last.merchant?.name || last.description, amount: Math.abs(last.amount), last: day(last.date), next, expected });
  }
  return out.sort((a, b) => b.amount - a.amount);
}

/** Recorrentes que ainda faltam cair no mês. Fica fora a que já tem entrada de valor parecido (70% a 143%) no mês, mesmo com outra descrição: é o mesmo salário. */
function missingIncome(view: Snapshot, now: string) {
  const cards = cardIds(view);
  const got = countedTx(view).filter((t) => monthKey(t.date) === now.slice(0, 7) && isIncome(t, cards)).map((t) => Math.abs(t.amount));
  return recurringIncome(view, now).filter((i) => i.expected && !got.some((g) => g / i.amount >= 0.7 && g / i.amount <= 1.43));
}

/**
 * Saldo previsto para o último dia do mês, em dinheiro que entra e sai das contas:
 * saldo de hoje + entradas recorrentes que ainda faltam − faturas que vencem até o fim do mês
 * − recorrentes que não são do cartão − estimativa dos gastos de débito do resto do mês.
 * Compras no cartão não entram: caem na fatura do mês seguinte. Empréstimos também não: a Pluggy só informa o saldo devedor.
 */
export function cashOutlook(s: Snapshot, view: Snapshot, now = today()) {
  const month = now.slice(0, 7);
  const end = monthEnd(month);
  const daysLeft = daysIn(month) - Number(now.slice(8));
  const cards = cardIds(s);
  const cash = s.accounts.filter((a) => a.type === "BANK").reduce((x, a) => x + (a.balance ?? 0), 0);

  const income = missingIncome(view, now);
  const incoming = income.reduce((x, i) => x + i.amount, 0);

  const events = agenda(s, view, daysLeft);
  const bills = events.filter((e) => e.kind === "vence" && e.date <= end);
  const billsTotal = bills.reduce((x, e) => x + e.amount, 0);

  const subs = recurring(view);
  const cardOf = new Map(subs.map((r) => [r.key, cards.has(r.accountId)]));
  const fixed = events.filter((e) => e.kind === "recorrente" && e.date <= end && !cardOf.get(e.key ?? ""));
  const fixedTotal = fixed.reduce((x, e) => x + e.amount, 0);

  // Gasto variável de débito: média por dia dos 3 últimos meses fechados, sem parcelas nem recorrentes (já contados acima).
  const skip = new Set(subs.flatMap((r) => r.txIds));
  const past = [-3, -2, -1].map((n) => addMonths(month, n));
  const debit = countedTx(view).filter(
    (t) => isExpense(t) && !cards.has(t.accountId) && !isInstallment(t) && !skip.has(t.id) && past.includes(monthKey(t.date)),
  );
  const firstMonth = view.transactions.map((t) => monthKey(t.date)).sort()[0];
  const usable = past.filter((m) => firstMonth && m >= firstMonth);
  const perDay = usable.length ? debit.filter((t) => usable.includes(monthKey(t.date))).reduce((x, t) => x + Math.abs(t.amount), 0) / usable.reduce((x, m) => x + daysIn(m), 0) : 0;
  const daily = perDay * daysLeft;

  const balance = cash + incoming - billsTotal - fixedTotal - daily;
  return { month, end, daysLeft, cash, income, incoming, bills, billsTotal, fixedTotal, perDay, daily, balance };
}

/**
 * Projeção por categoria com orçamento: o gasto até agora + parcelas que ainda caem no mês +
 * a média diária dos 3 últimos meses nos dias que faltam. "estoura" quando a projeção passa do limite.
 */
export function categoryOutlook(view: Snapshot, budgets: Budgets, now = today()) {
  const month = now.slice(0, 7);
  const daysLeft = daysIn(month) - Number(now.slice(8));
  const past = [-3, -2, -1].map((n) => addMonths(month, n));
  const firstMonth = view.transactions.map((t) => monthKey(t.date)).sort()[0];
  const usable = past.filter((m) => firstMonth && m >= firstMonth);
  const pastDays = usable.reduce((x, m) => x + daysIn(m), 0);
  const spentNow = new Map(byCategory(view, month).map((c) => [c.id, c.total]));
  const pastTotals = usable.map((m) => new Map(byCategory(view, m).map((c) => [c.id, c.total])));
  const upcoming = new Map<string, number>();
  for (const t of view.transactions)
    if (isExpense(t) && isFuture(t) && monthKey(t.date) === month) upcoming.set(groupId(t), (upcoming.get(groupId(t)) ?? 0) + Math.abs(t.amount));

  return Object.entries(budgets.category)
    .filter(([, limit]) => limit > 0)
    .map(([id, limit]) => {
      const spent = spentNow.get(id) ?? 0;
      const later = upcoming.get(id) ?? 0;
      const perDay = pastDays ? pastTotals.reduce((x, m) => x + (m.get(id) ?? 0), 0) / pastDays : 0;
      const projected = spent + later + perDay * daysLeft;
      return { id, limit, spent, projected, over: projected > limit, gap: limit - projected };
    })
    .sort((a, b) => b.projected / b.limit - a.projected / a.limit);
}

/**
 * Entradas de um mês, pela mesma conta da Home e de Transações (`monthly` → `totals`): `received`.
 * Para o mês atual soma `expected`: recorrentes que ainda faltam cair (missingIncome).
 */
export function monthIncome(view: Snapshot, month: string, now = today()) {
  const received = monthly(view, 1000, month).find((m) => m.month === month)?.income ?? 0;
  if (month !== now.slice(0, 7)) return { received, expected: 0, total: received };
  const expected = missingIncome(view, now).reduce((x, i) => x + i.amount, 0);
  return { received, expected, total: received + expected };
}
