// node --test lib/describe.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({ resolve: (id, ctx, next) => next(/^\.\/\w+$/.test(id) ? `${id}.ts` : id, ctx) });
const { describe } = await import("./describe.ts");

test("texto alternativo do gráfico lista os valores; no modo demonstração só leva o texto mascarado", () => {
  const data = [{ label: "Jan", tip: [{ text: "R$ 10,00" }] }, { label: "Fev", tip: [{ text: "Entradas R$ 5,00" }, { text: "Saídas R$ 3,00" }] }];
  assert.equal(describe("Gastos", data), "Gastos. Jan: R$ 10,00; Fev: Entradas R$ 5,00, Saídas R$ 3,00.");
  assert.equal(describe("Gastos", [{ label: "Jan", tip: [{ text: "R$ •••••" }] }]), "Gastos. Jan: R$ •••••.");
  assert.equal(describe("Gastos", []), "Gastos. Sem dados.");
});
