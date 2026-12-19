import { byCategory, spendingByCard } from "./analytics";
import type { Snapshot } from "./types";

/** Limite mensal em reais: por id do grupo de categoria e por final de cartão. */
export type Budgets = { category: Record<string, number>; card: Record<string, number> };

/** Uso de cada limite no mês, do mais perto de estourar para o mais folgado. */
export function budgetUsage(s: Snapshot, budgets: Budgets, month: string) {
  const cats = new Map(byCategory(s, month).map((c) => [c.id, c.total]));
  const cards = new Map(spendingByCard(s, month).map((c) => [c.last4, c.total]));
  return [
    ...Object.entries(budgets.category).map(([key, limit]) => ({ kind: "category" as const, key, limit, spent: cats.get(key) ?? 0 })),
    ...Object.entries(budgets.card).map(([key, limit]) => ({ kind: "card" as const, key, limit, spent: Math.max(0, cards.get(key) ?? 0) })),
  ].sort((a, b) => b.spent / b.limit - a.spent / a.limit);
}
export type Usage = ReturnType<typeof budgetUsage>[number];

/**
 * Ritmo do mês: quanto do mês já passou (0 a 1) a partir de uma data "YYYY-MM-DD" dentro dele.
 * Dia 1 de 30 = 1/30; último dia = 1.
 */
export function monthElapsed(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  return d / new Date(y, m, 0).getDate();
}

/**
 * Aviso por ritmo: o limite ainda não estourou, mas o gasto vai à frente do mês.
 * Exemplo: 60% do limite com 30% do mês. Só vale depois de 20% do mês (poucos dias dão projeção ruim)
 * e quando o gasto passa o ritmo em pelo menos 25 pontos; acima de 80% o aviso de limite já cobre.
 * Devolve a projeção para o fim do mês (gasto ÷ parte do mês), ou null se não há o que avisar.
 */
export function paceWarning(spent: number, limit: number, elapsed: number): { used: number; projected: number } | null {
  if (limit <= 0 || elapsed < 0.2 || elapsed >= 1) return null;
  const used = spent / limit;
  if (used > 0.8 || used < 0.4 || used - elapsed < 0.25) return null;
  return { used, projected: spent / elapsed };
}

/**
 * Total do orçamento contra as entradas do mês.
 * Só limites de categoria entram na soma: o limite de cartão pega as mesmas compras e contaria em dobro.
 * `entradas` = o que já caiu no mês + o que ainda é esperado (salário recorrente). "comprometido" é a parte das entradas
 * reservada em limites; "sobra" é o que não tem limite (negativo quando os limites passam das entradas).
 */
export function budgetTotals(usage: Usage[], received: number, expected = 0) {
  const cats = usage.filter((u) => u.kind === "category");
  const limits = cats.reduce((x, u) => x + u.limit, 0);
  const spent = cats.reduce((x, u) => x + u.spent, 0);
  const income = received + expected;
  return {
    limits, spent, received, expected, income,
    committed: income > 0 ? limits / income : null,
    free: income - limits,
    over: limits > income,
    spentOfLimits: limits > 0 ? spent / limits : null,
  };
}

/** Gasto total do mês (mesma conta da Home) contra o total orçado e contra as entradas. Null quando não há base para dividir. */
export function spentShare(spent: number, limits: number, income: number) {
  return {
    ofLimits: limits > 0 ? spent / limits : null,
    ofIncome: income > 0 ? spent / income : null,
    left: income - spent,
  };
}
