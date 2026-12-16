"use server";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { cardNumber, txName } from "@/lib/analytics";
import { ICONS, pick, type IconName } from "@/lib/categories";
import { privacy } from "@/lib/privacy";
import { ruleKey } from "@/lib/rules";
import { readBudgets, readCustomGroups, readOwners, readRules, readSnapshot, writeBudgets, writeCustomGroups, writeOwners, writeRules } from "@/lib/store";

/** group vazio desfaz a troca desta transação. */
export async function setCategory(txId: string, group: string, scope: "one" | "all" | "card") {
  const s = await readSnapshot();
  const t = s?.transactions.find((x) => x.id === txId);
  if (!t || (await privacy()).hidden) return;
  if (group && !s?.groups?.some((g) => g.id === group)) throw new Error("Categoria não existe mais.");
  const category = group && pick(group);
  const r = await readRules();
  delete r.overrides[txId];
  if (category && scope === "one") r.overrides[txId] = category;
  if (category && scope !== "one") {
    const match = ruleKey(t);
    const card = scope === "card" ? (cardNumber(t) ?? undefined) : undefined;
    r.rules = [...r.rules.filter((x) => x.match !== match || x.card !== card), { id: randomUUID(), match, card, category }];
  }
  await writeRules(r);
  revalidatePath("/", "layout");
}

/** De quem é a compra: só esta, ou todas desse estabelecimento. */
export async function setOwner(txId: string, owner: string, scope: "one" | "all") {
  const s = await readSnapshot();
  const t = s?.transactions.find((x) => x.id === txId);
  const who = owner.trim().slice(0, 30);
  if (!s || !t || !who || (await privacy()).hidden) return;
  const o = await readOwners();
  if (scope === "one") o.overrides[txId] = who;
  else {
    const match = ruleKey(t);
    for (const x of s.transactions) if (ruleKey(x) === match) delete o.overrides[x.id];
    o.rules = [...o.rules.filter((r) => r.match !== match), { match, name: txName(t), owner: who }];
  }
  await writeOwners(o);
  revalidatePath("/", "layout");
}

export async function deleteRule(form: FormData) {
  if ((await privacy()).hidden) return;
  const r = await readRules();
  await writeRules({ ...r, rules: r.rules.filter((x) => x.id !== form.get("id")) });
  revalidatePath("/", "layout");
}

export async function createCategory(input: { name: string; icon: string; color: string }): Promise<string> {
  const name = input.name.trim().slice(0, 30);
  if ((await privacy()).hidden) throw new Error("Desligado no modo demonstração.");
  if (!name || !ICONS.includes(input.icon as IconName) || !/^#[0-9a-f]{6}$/i.test(input.color)) throw new Error("Dê um nome, um ícone e uma cor.");
  const id = `c-${randomUUID().slice(0, 8)}`;
  await writeCustomGroups([...(await readCustomGroups()), { id, name, icon: input.icon as IconName, color: input.color, custom: true }]);
  revalidatePath("/", "layout");
  return id;
}

/** Apaga a categoria criada e tudo que aponta para ela; as transações voltam à categoria automática. */
export async function deleteCategory(form: FormData) {
  const id = String(form.get("id"));
  if ((await privacy()).hidden) return;
  const r = await readRules();
  await writeRules({
    overrides: Object.fromEntries(Object.entries(r.overrides).filter(([, c]) => c !== pick(id))),
    rules: r.rules.filter((x) => x.category !== pick(id)),
  });
  const budgets = await readBudgets();
  delete budgets.category[id];
  await writeBudgets(budgets);
  await writeCustomGroups((await readCustomGroups()).filter((g) => g.id !== id));
  revalidatePath("/", "layout");
}
