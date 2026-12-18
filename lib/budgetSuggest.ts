import { addMonths, byCategory, monthKey, spendingByCard } from "./analytics";
import type { Snapshot } from "./types";

export type Base = { month: string; total: number };
export type Suggestion = { value: number; average: number; base: Base[] };

/** Arredonda para cima: de 10 em 10 até R$ 100, de 50 em 50 acima disso. */
export const roundLimit = (v: number) => (v <= 0 ? 0 : v <= 100 ? Math.ceil(v / 10) * 10 : Math.ceil(v / 50) * 50);

/** Gasto do alvo ("category:id" ou "card:final") em cada um dos n meses completos antes de `month`. Meses anteriores ao primeiro dado não entram. */
export function monthlyBase(s: Snapshot, target: string, month: string, n = 3): Base[] {
  const [, kind, key] = /^(category|card):(.+)$/.exec(target) ?? [];
  if (!key) return [];
  const first = s.transactions.reduce((m, t) => (monthKey(t.date) < m ? monthKey(t.date) : m), "9999-99");
  const out: Base[] = [];
  for (let i = n; i >= 1; i--) {
    const m = addMonths(month, -i);
    if (m < first) continue;
    const list = kind === "category" ? byCategory(s, m).map((c) => [c.id, c.total] as const) : spendingByCard(s, m).map((c) => [c.last4, c.total] as const);
    out.push({ month: m, total: Math.max(0, list.find(([id]) => id === key)?.[1] ?? 0) });
  }
  return out;
}

/** Média simples dos meses da base; sem base ou sem gasto, não há sugestão. */
export function suggestFromBase(base: Base[]): Suggestion | null {
  if (base.length === 0) return null;
  const average = base.reduce((a, b) => a + b.total, 0) / base.length;
  const value = roundLimit(average);
  return value > 0 ? { value, average, base } : null;
}
