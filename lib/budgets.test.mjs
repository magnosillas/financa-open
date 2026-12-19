// node --test lib/budgets.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({ resolve: (id, ctx, next) => next(/^\.\/\w+$/.test(id) ? `${id}.ts` : id, ctx) });
const { budgetTotals, monthElapsed, paceWarning, spentShare } = await import("./budgets.ts");

test("parte do mês que já passou", () => {
  assert.equal(monthElapsed("2026-12-31"), 1);
  assert.equal(monthElapsed("2026-12-15").toFixed(3), (15 / 31).toFixed(3));
  assert.equal(monthElapsed("2026-02-14"), 0.5); // fevereiro de 2026 tem 28 dias
});

test("60% do limite com 30% do mês avisa e projeta o fim do mês", () => {
  const w = paceWarning(600, 1000, 0.3);
  assert.ok(w);
  assert.equal(w.used, 0.6);
  assert.equal(w.projected, 2000);
});

test("no ritmo, cedo demais, já passando de 80% ou sem limite: nada a avisar", () => {
  assert.equal(paceWarning(500, 1000, 0.5), null); // no ritmo
  assert.equal(paceWarning(300, 1000, 0.1), null); // poucos dias de mês
  assert.equal(paceWarning(900, 1000, 0.5), null); // o aviso de 80% já cobre
  assert.equal(paceWarning(100, 0, 0.5), null);
  assert.equal(paceWarning(450, 1000, 1), null); // mês acabou
});

test("total do orçamento: soma só categorias e compara com as entradas", () => {
  const usage = [
    { kind: "category", key: "mercado", limit: 1000, spent: 400 },
    { kind: "category", key: "lazer", limit: 500, spent: 600 },
    { kind: "card", key: "1234", limit: 900, spent: 300 }, // cartão repete compras das categorias: fora da soma
  ];
  const t = budgetTotals(usage, 3000, 2000);
  assert.equal(t.limits, 1500);
  assert.equal(t.spent, 1000);
  assert.equal(t.income, 5000);
  assert.equal(t.free, 3500);
  assert.equal(t.committed, 0.3);
  assert.equal(t.over, false);
  assert.equal(t.spentOfLimits, 1000 / 1500);
});

test("total do orçamento: limites acima das entradas avisam, sem entrada não divide por zero", () => {
  const usage = [{ kind: "category", key: "mercado", limit: 6000, spent: 0 }];
  const t = budgetTotals(usage, 5000);
  assert.equal(t.over, true);
  assert.equal(t.free, -1000);
  assert.equal(budgetTotals(usage, 0).committed, null);
  const none = budgetTotals([], 1000);
  assert.equal(none.limits, 0);
  assert.equal(none.spentOfLimits, null);
});

test("gasto total do mês contra orçado e entradas", () => {
  const r = spentShare(1500, 3000, 6000);
  assert.equal(r.ofLimits, 0.5);
  assert.equal(r.ofIncome, 0.25);
  assert.equal(r.left, 4500);
  const none = spentShare(500, 0, 0);
  assert.equal(none.ofLimits, null);
  assert.equal(none.ofIncome, null);
  assert.equal(none.left, -500);
});
