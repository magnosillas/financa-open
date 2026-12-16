import { addMonths, monthly, savingsBoxes, today } from "./analytics";
import type { Snapshot } from "./types";

/** Meta de economia. box: id de um cofrinho/reserva do banco cujo saldo conta como guardado. */
export type Goal = { id: string; name: string; target: number; saved: number; deadline?: string; box?: string };

/** Sobra média por mês (entradas menos saídas) dos 3 últimos meses fechados; nunca negativa. */
export function monthlySurplus(view: Snapshot): number {
  const past = monthly(view, 3, addMonths(today().slice(0, 7), -1));
  return past.length ? Math.max(0, past.reduce((x, m) => x + m.income - m.expense, 0) / past.length) : 0;
}

/** Quanto já tem, quanto falta e quanto guardar por mês (ou, sem prazo, em quantos meses chega no ritmo da sua sobra). */
export function goalPlan(g: Goal, s: Snapshot, surplus: number) {
  const box = g.box ? savingsBoxes(s).find((b) => b.id === g.box) : undefined;
  const saved = g.saved + (box?.amount ?? 0);
  const left = Math.max(0, g.target - saved);
  const now = today();
  const months = g.deadline
    ? Math.max(1, (Number(g.deadline.slice(0, 4)) - Number(now.slice(0, 4))) * 12 + Number(g.deadline.slice(5, 7)) - Number(now.slice(5, 7)))
    : null;
  return {
    saved,
    left,
    pct: g.target > 0 ? Math.min(100, (saved / g.target) * 100) : 0,
    done: left <= 0.005,
    late: !!g.deadline && g.deadline < now && left > 0.005,
    months,
    perMonth: months ? left / months : null,
    eta: !months && surplus > 0 ? Math.ceil(left / surplus) : null,
    boxName: box?.name,
  };
}
