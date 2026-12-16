import { classify, groupId, isInternal, isVague, pick, type Words } from "./categories";
import type { Transaction } from "./types";

export type Rule = { id: string; match: string; card?: string; category: string };
export type Rules = { overrides: Record<string, string>; rules: Rule[] };

/**
 * Aprende um valor por loja a partir de exemplos: pelo menos 2, com 80% iguais. Serve para o dono e para a categoria.
 */
export function learn(examples: { key: string; value: string }[]) {
  const all = new Map<string, Map<string, number>>();
  for (const { key, value } of examples) {
    const m = all.get(key) ?? new Map<string, number>();
    all.set(key, m.set(value, (m.get(value) ?? 0) + 1));
  }
  const out = new Map<string, { value: string; hits: number; total: number }>();
  for (const [key, m] of all) {
    const total = [...m.values()].reduce((a, b) => a + b, 0);
    const [value, hits] = [...m].sort((a, b) => b[1] - a[1])[0];
    if (total >= 2 && hits / total >= 0.8) out.set(key, { value, hits, total });
  }
  return out;
}

/** Descrição sem datas, parcelas e códigos: "Pop 15nov 23h47min" e "Pop 2dez 8h" viram "pop". */
export function ruleKey(t: Pick<Transaction, "description" | "merchant">): string {
  const words = (t.merchant?.name || t.description || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w && !/^[a-z]$/.test(w)); // letra solta é resto de nome cortado pelo banco
  // "99" e "99Food" só têm palavras com número: aí vale o texto inteiro.
  return words.filter((w) => !/\d/.test(w)).join(" ") || words.join(" ");
}

const last4 = (t: Transaction) => t.creditCardMetadata?.cardNumber?.slice(-4);

/** Troca só da transação (vale para a compra toda) vence regra; regra de um cartão vence regra geral. */
export function applyRules(txs: Transaction[], { overrides, rules }: Rules): void {
  const ofPurchase = new Map(txs.flatMap((t) => (t.purchaseId && overrides[t.id] ? [[t.purchaseId, overrides[t.id]] as const] : [])));
  const learned = learn(txs.flatMap((t) => (overrides[t.id] ? [{ key: ruleKey(t), value: overrides[t.id] }] : [])));
  for (const t of txs) {
    const key = ruleKey(t);
    const same = rules.filter((r) => r.match === key);
    const mark = overrides[t.id] ?? (t.type === "DEBIT" && t.purchaseId ? ofPurchase.get(t.purchaseId) : undefined);
    const rule = (same.find((r) => r.card && r.card === last4(t)) ?? same.find((r) => !r.card))?.category;
    const l = learned.get(key);
    const category = mark ?? rule ?? l?.value;
    if (!category || category === t.category) continue;
    t.groupWhy = mark ? "você escolheu" : rule ? "sua regra para essa loja" : `aprendido: você escolheu em ${l!.hits} dessa loja`;
    if (!mark && !rule) t.learned = true;
    t.bankCategory = t.category ?? null;
    t.category = category;
  }
}

/**
 * Grava em cada transação o grupo e o porquê. Quando nem o banco nem as palavras dizem algo certo, usa o que
 * o banco disse nas outras compras da mesma loja.
 */
export function assignGroups(txs: Transaction[], words: Words): void {
  const clear = (t: Transaction) => t.type === "DEBIT" && t.bankCategory === undefined && !isInternal(t) && !isVague(t);
  const learned = learn(txs.filter(clear).map((t) => ({ key: ruleKey(t), value: groupId(t) })));
  const bought = new Map(txs.filter((t) => clear(t) && !/^iof\b/i.test(t.description)).flatMap((t) => (t.purchaseId ? [[t.purchaseId, groupId(t)] as const] : [])));
  for (const t of txs) {
    const found = classify(t, words);
    const spend = t.type === "DEBIT" || !!t.creditCardMetadata;
    if (found.sure || !spend) {
      t.group = found.group;
      t.groupWhy ??= found.why;
      continue;
    }
    const same = t.purchaseId && bought.get(t.purchaseId);
    const l = learned.get(ruleKey(t));
    t.group = same || l?.value || found.group;
    t.groupWhy = same ? "a mesma da compra" : l ? `aprendido: ${l.hits} de ${l.total} compras nessa loja` : found.why;
  }
}
