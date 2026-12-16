"use server";
import { revalidatePath } from "next/cache";
import { privacy } from "@/lib/privacy";
import { readBudgets, writeBudgets } from "@/lib/store";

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
