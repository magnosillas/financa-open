// node --test lib/portfolio.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({ resolve: (id, ctx, next) => next(/^\.\/\w+$/.test(id) ? `${id}.ts` : id, ctx) });
const { portfolio, productKey } = await import("./portfolio.ts");
const { overview } = await import("./analytics.ts");

const inv = (id, itemId, name, balance, extra = {}) => ({ id, itemId, name, balance, type: "FIXED_INCOME", date: "2026-03-01T00:00:00.000Z", ...extra });
const snap = () => ({
  items: [{ id: "nu", connector: { name: "MeuPluggy" } }, { id: "mp", connector: { name: "MeuPluggy" } }],
  accounts: [
    { id: "a1", itemId: "nu", type: "BANK", name: "Nu Pagamentos", balance: 0 },
    {
      id: "a2", itemId: "mp", type: "BANK", name: "Mercado Pago", balance: 0,
      bankData: { reservedBalances: [
        { identification: "c1", name: "Viagem", availableAmounts: [{ amount: 300 }] },
        { identification: "c2", name: "Reserva", availableAmounts: [{ amount: 700 }] },
      ] },
    },
  ],
  investments: [
    inv("i1", "nu", "RDB 110% CDI venc 15/03/2027", 100, { date: "2026-05-01T00:00:00.000Z", amountProfit: 5 }),
    inv("i2", "nu", "RDB 108% CDI venc 02/06/2026", 250, { date: "2026-02-01T00:00:00.000Z", amountProfit: 10 }),
    inv("i3", "nu", "Fundo Alfa", 50, { type: "MUTUAL_FUND" }),
  ],
  loans: [],
  transactions: [],
});

test("chave do produto ignora datas, percentuais e números", () => {
  assert.equal(productKey("RDB 110% CDI venc 15/03/2027"), productKey("RDB 108,5% CDI venc 02/06/2026"));
});

test("um cartão por banco; aplicações do mesmo produto viram um grupo com linhas por data", () => {
  const cards = portfolio(snap());
  assert.deepEqual(cards.map((c) => [c.bank, c.total]), [["Mercado Pago", 1000], ["Nubank", 400]]);
  const nu = cards.find((c) => c.bank === "Nubank");
  assert.equal(nu.groups.length, 2);
  const rdb = nu.groups[0];
  assert.equal(rdb.total, 350);
  assert.equal(rdb.profit, 15);
  assert.deepEqual(rdb.lines.map((l) => l.id), ["i2", "i1"]); // mais antigo primeiro
});

test("cofrinhos ficam no cartão do banco, um grupo cada", () => {
  const mp = portfolio(snap()).find((c) => c.bank === "Mercado Pago");
  assert.deepEqual(mp.groups.map((g) => [g.kind, g.name, g.total]), [["box", "Reserva", 700], ["box", "Viagem", 300]]);
});

test("soma dos cartões fecha com o total da visão geral", () => {
  const s = snap();
  assert.equal(portfolio(s).reduce((x, c) => x + c.total, 0), overview(s).invested);
});

test("exceções: regra por nome e por id juntam grupos", () => {
  const rules = { rules: [{ match: "fundo", group: "Caixinha" }], overrides: { i1: "Caixinha" } };
  const nu = portfolio(snap(), rules).find((c) => c.bank === "Nubank");
  const g = nu.groups.find((x) => x.name === "Caixinha");
  assert.deepEqual(g.lines.map((l) => l.id).sort(), ["i1", "i3"]);
  assert.equal(nu.groups.length, 2);
});
