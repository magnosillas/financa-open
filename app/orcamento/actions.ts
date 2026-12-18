"use server";
import { revalidatePath } from "next/cache";
import { privacy } from "@/lib/privacy";
import { aiProvider, askAI } from "@/lib/ai";
import { takeAiQuota } from "@/lib/aiQuota";
import { addMonths, brl, byCategory, parseMonth } from "@/lib/analytics";
import { monthlyBase, roundLimit, suggestFromBase } from "@/lib/budgetSuggest";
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

export type LimitSuggestion = { value?: number; note: string };

/** Sugere o valor do limite para um alvo ("category:id" ou "card:final"). Não grava nada: o usuário ajusta e salva. */
export async function suggestLimit(target: string, month: string, mode: "media" | "ia"): Promise<LimitSuggestion> {
  const loaded = await loadView();
  if (!loaded || (await privacy()).hidden) return { note: "Sem dados para sugerir." };
  const m = parseMonth(month);
  const base = monthlyBase(loaded.view, target, m);
  const avg = suggestFromBase(base);
  const list = base.map((b) => `${b.month.slice(5)}/${b.month.slice(0, 4)}: ${brl(b.total)}`).join(", ");
  if (!avg) return { note: "Ainda não há gastos nos meses anteriores para calcular a média." };
  const byAverage = { value: avg.value, note: `Média de ${base.length} ${base.length === 1 ? "mês" : "meses"} (${list}) = ${brl(avg.average)}, arredondada para ${brl(avg.value)}.` };
  if (mode === "media" || aiProvider() === "off") return mode === "media" ? byAverage : { ...byAverage, note: `IA desligada neste ambiente. ${byAverage.note}` };

  try {
    if (aiProvider() === "groq" && !(await takeAiQuota()).ok) return { ...byAverage, note: `Você chegou ao limite diário de IA. ${byAverage.note}` };
    // Vai só o tipo do alvo e os totais por mês: sem lojas, sem descrições.
    const name = target.startsWith("card:") ? "um cartão de crédito" : `a categoria "${loaded.view.groups?.find((g) => `category:${g.id}` === target)?.name ?? "gastos"}"`;
    const answer = await askAI(
      "Você ajuda a definir o limite mensal de gastos em um app de finanças pessoais. Responda só com um número em reais, sem texto, sem símbolo e sem explicação.",
      `Gastos mensais de ${name}: ${base.map((b) => b.total.toFixed(2)).join(", ")} (do mais antigo ao mais recente). Sugira um limite mensal realista, levando em conta a tendência.`,
    );
    const clean = answer.includes(",") ? answer.replace(/\./g, "").replace(",", ".") : answer;
    const v = Number(/\d+(?:\.\d+)?/.exec(clean)?.[0]);
    const top = Math.max(...base.map((b) => b.total));
    // Resposta fora do razoável (zero, absurda): fica com a média.
    if (!Number.isFinite(v) || v <= 0 || v > top * 3) throw new Error("fora do razoável");
    return { value: roundLimit(v), note: `Sugestão da IA a partir de ${list}. Confira antes de salvar.` };
  } catch {
    return { ...byAverage, note: `A IA não respondeu; usei a média. ${byAverage.note}` };
  }
}
