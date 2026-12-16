"use server";
import { revalidatePath } from "next/cache";
import { privacy } from "@/lib/privacy";
import { addMonths, byCategory, parseMonth } from "@/lib/analytics";
import { readBudgets, writeBudgets } from "@/lib/store";
import { loadView } from "@/lib/view";

/** target: "category:mercado" ou "card:" e o final do cartão. Sem limite válido, remove. */
export async function saveBudget(form: FormData) {
  const [, kind, key] = /^(category|card):(.+)$/.exec(String(form.get("target"))) ?? [];
  if (!key || (await privacy()).hidden) return;
  const limit = Number(form.get("limit"));
  const budgets = await readBudgets();
  const group = budgets[kind as "category" | "card"];
  if (limit > 0) group[key] = limit;
  else delete group[key];
  await writeBudgets(budgets);
  revalidatePath("/", "layout");
}

/** Sugere um limite por categoria: a média dos 3 meses anteriores ao mês aberto, arredondada para cima de 50 em 50. Não mexe nos limites que já existem. */
export async function suggestBudgets(form: FormData) {
  const loaded = await loadView();
  if (!loaded || (await privacy()).hidden) return;
  const month = parseMonth(String(form.get("mes") ?? ""));
  const totals = new Map<string, number>();
  for (const m of [-3, -2, -1].map((n) => addMonths(month, n)))
    for (const c of byCategory(loaded.view, m)) totals.set(c.id, (totals.get(c.id) ?? 0) + c.total);
  const budgets = await readBudgets();
  const top = [...totals.entries()]
    .filter(([id]) => id !== "interno" && id !== "renda" && id !== "transferencias" && id !== "outros" && !(id in budgets.category))
    .sort((a, b) => b[1] - a[1]).slice(0, 6);
  for (const [id, sum] of top) {
    const limit = Math.ceil(sum / 3 / 50) * 50;
    if (limit > 0) budgets.category[id] = limit;
  }
  await writeBudgets(budgets);
  revalidatePath("/", "layout");
}
