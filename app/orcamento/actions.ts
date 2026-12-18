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

/** Sugere o valor do limite para um alvo ("category:id" ou "card:final"). Começa pela média dos meses anteriores; se a IA estiver ligada e com cota, ela refina o valor. Não grava nada: o usuário ajusta e salva. */
export async function suggestLimit(target: string, month: string): Promise<LimitSuggestion> {
  const loaded = await loadView();
  if (!loaded || (await privacy()).hidden) return { note: "Sem dados para sugerir." };
  const base = monthlyBase(loaded.view, target, parseMonth(month));
  const avg = suggestFromBase(base);
  if (!avg) return { note: "Ainda não há gastos nos meses anteriores para calcular a média." };
  const list = base.map((b) => `${b.month.slice(5)}/${b.month.slice(0, 4)}: ${brl(b.total)}`).join(", ");
  const byAverage = { value: avg.value, note: `Média dos últimos ${base.length} ${base.length === 1 ? "mês" : "meses"} (${list}) = ${brl(avg.average)}, arredondada para ${brl(avg.value)}.` };
  if (aiProvider() === "off") return byAverage;

  try {
    if (aiProvider() === "groq" && !(await takeAiQuota()).ok) return byAverage;
    // Vai só o tipo do alvo e os totais por mês: sem lojas, sem descrições.
    const name = target.startsWith("card:") ? "um cartão de crédito" : `a categoria "${loaded.view.groups?.find((g) => `category:${g.id}` === target)?.name ?? "gastos"}"`;
    const answer = await askAI(
      "Você ajuda a definir o limite mensal de gastos em um app de finanças pessoais. Responda em uma linha, no formato: VALOR; motivo curto. VALOR é só o número em reais, sem símbolo.",
      `Gastos mensais de ${name}: ${base.map((b) => b.total.toFixed(2)).join(", ")} (do mais antigo ao mais recente). A média arredondada é ${avg.value}. Sugira um limite mensal realista, levando em conta a tendência; pode manter a média.`,
    );
    const [raw, ...rest] = answer.trim().split(";");
    const clean = raw.includes(",") ? raw.replace(/\./g, "").replace(",", ".") : raw;
    const v = Number(/\d+(?:\.\d+)?/.exec(clean)?.[0]);
    const why = rest.join(";").replace(/\s+/g, " ").trim().slice(0, 160);
    const top = Math.max(...base.map((b) => b.total));
    // Resposta fora do razoável ou sem motivo: fica com a média, sem barulho.
    if (!Number.isFinite(v) || v <= 0 || v > top * 3 || !why) return byAverage;
    return { value: roundLimit(v), note: `${byAverage.note} IA sugere ${brl(roundLimit(v))}: ${why}` };
  } catch {
    return byAverage;
  }
}
