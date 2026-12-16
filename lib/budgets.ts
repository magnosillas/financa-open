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
