// node --test lib/budgets.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({ resolve: (id, ctx, next) => next(/^\.\/\w+$/.test(id) ? `${id}.ts` : id, ctx) });
const { monthElapsed, paceWarning } = await import("./budgets.ts");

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
