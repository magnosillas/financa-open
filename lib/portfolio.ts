import { institution, savingsBoxes } from "./analytics";
import type { Investment, Snapshot } from "./types";

/**
 * Exceções editáveis em data/investment-groups.json:
 * rules: o nome da aplicação (regex, sem acento nem maiúscula) que bate vai para o grupo "group";
 * overrides: o id de uma aplicação vai direto para o grupo.
 * Sem exceção, o grupo é o do próprio produto: mesmo banco, mesmo tipo e mesmo nome sem datas e números.
 */
export type InvestGroupRules = { rules: { match: string; group: string }[]; overrides: Record<string, string> };
export const NO_GROUP_RULES: InvestGroupRules = { rules: [], overrides: {} };

export type Line = { id: string; name: string; date: string | null; original: number | null; profit: number | null; balance: number };
export type Group = { key: string; kind: "box" | "product"; name: string; type: string; total: number; profit: number | null; lines: Line[] };
export type BankCard = { bank: string; total: number; profit: number | null; groups: Group[] };

const plain = (x: string) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** "RDB 110% CDI venc 15/03/2027" e "RDB 108% CDI venc 02/06/2026" viram "rdb cdi venc". */
export const productKey = (name: string) =>
  plain(name).replace(/\d+([.,]\d+)?\s*%?/g, " ").replace(/[^a-z]+/g, " ").trim() || plain(name).trim();

const isoOrNull = (d: unknown) => (d ? new Date(String(d)).toISOString() : null);
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const profitOf = (lines: Line[]) => (lines.some((l) => l.profit != null) ? sum(lines.map((l) => l.profit ?? 0)) : null);

function groupName(i: Investment, rules: InvestGroupRules) {
  const forced = rules.overrides[i.id] ?? rules.rules.find((r) => new RegExp(r.match, "i").test(plain(i.name)))?.group;
  if (forced) return { key: `x:${forced}`, label: forced };
  return { key: `${i.type}:${productKey(i.name)}`, label: "" };
}

/** Um cartão por banco: cofrinhos (saldo reservado da conta) e aplicações agrupadas por produto. */
export function portfolio(s: Snapshot, rules: InvestGroupRules = NO_GROUP_RULES): BankCard[] {
  const bankOfItem = (itemId: string) => {
    const acc = s.accounts.find((a) => a.itemId === itemId);
    return acc ? institution(s, acc) : (s.items.find((i) => i.id === itemId)?.connector?.name ?? "Outros");
  };
  const cards = new Map<string, Group[]>();
  const add = (bank: string, g: Group) => cards.set(bank, [...(cards.get(bank) ?? []), g]);

  for (const b of savingsBoxes(s)) {
    const line: Line = { id: b.id, name: b.name, date: null, original: null, profit: null, balance: b.amount };
    add(b.bank, { key: `box:${b.id}`, kind: "box", name: b.name, type: "BOX", total: b.amount, profit: null, lines: [line] });
  }

  const products = new Map<string, { bank: string; type: string; label: string; items: Investment[] }>();
  for (const i of s.investments) {
    const bank = bankOfItem(i.itemId);
    const { key, label } = groupName(i, rules);
    const k = `${bank}|${key}`;
    const p = products.get(k) ?? { bank, type: i.type, label, items: [] };
    p.items.push(i);
    products.set(k, p);
  }
  for (const [k, p] of products) {
    const lines: Line[] = p.items
      .map((i) => ({
        id: i.id,
        name: i.name,
        date: isoOrNull(i.date ?? (i as { issueDate?: unknown }).issueDate),
        original: i.amountOriginal ?? null,
        profit: i.amountProfit ?? null,
        balance: i.balance ?? 0,
      }))
      .sort((a, b) => (a.date ?? "").localeCompare(b.date ?? "") || b.balance - a.balance);
    const name = p.label || (lines.length === 1 ? lines[0].name : p.items[0].name.replace(/\s*\d.*$/, "").trim() || p.items[0].name);
    add(p.bank, { key: k, kind: "product", name, type: p.type, total: sum(lines.map((l) => l.balance)), profit: profitOf(lines), lines });
  }

  return [...cards.entries()]
    .map(([bank, groups]) => {
      groups.sort((a, b) => b.total - a.total);
      return { bank, total: sum(groups.map((g) => g.total)), profit: profitOf(groups.flatMap((g) => g.lines)), groups };
    })
    .sort((a, b) => b.total - a.total);
}
