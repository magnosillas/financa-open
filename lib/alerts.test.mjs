// node --test lib/alerts.test.mjs
import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({ resolve: (id, ctx, next) => next(/^\.\/\w+$/.test(id) ? `${id}.ts` : id, ctx) });
const { alerts } = await import("./alerts.ts");
const { budgetUsage } = await import("./budgets.ts");

const brl = (n) => `R$${n.toFixed(2)}`;
const f = {
  brl,
  text: (v) => v ?? "",
  card: (last4) => `Cartão ${last4}`,
  account: (_s, a) => a?.name ?? "conta",
  link: () => "/x",
};
const NOW = "2026-03-10T15:00:00Z";
const card = { id: "card", type: "CREDIT", name: "Roxinho", balance: 0 };
const tx = (type, amount, description, extra = {}) => ({
  id: `${description}-${extra.date ?? "d"}`, accountId: extra.accountId ?? "card", type, amount, category: extra.category ?? "Shopping",
  description, status: "POSTED", date: `${extra.date ?? "2026-03-02"}T12:00:00.000Z`,
  creditCardMetadata: extra.meta ?? { billForecastDate: String(extra.date ?? "2026-03-02").slice(0, 7) },
});
const snap = (transactions, extra = {}) => ({
  syncedAt: "2026-03-10T00:00:00Z", items: [], accounts: [card, { id: "bank", type: "BANK", name: "Conta", balance: 0 }],
  bills: { card: [] }, transactions, errors: [], investments: [], loans: [], categories: [], recurring: {}, ...extra,
});
const run = (s, budgets = { category: {}, card: {} }, month = "2026-03") => alerts({ s, view: s, cards: {} }, budgets, month, f);
const ids = (list) => list.map((a) => a.id.split("|").slice(1).join("|"));

test("fatura 20% acima da média e mais de R$ 30: avisa; abaixo disso, não", () => {
  mock.timers.enable({ apis: ["Date"], now: new Date(NOW) });
  try {
    const month = (m, n) => tx("DEBIT", 100, `Compra ${m}-${n}`, { date: `${m}-05` });
    const base = ["2025-12", "2026-01", "2026-02"].map((m) => month(m, 1));
    const high = run(snap([...base, tx("DEBIT", 300, "Compra grande", { date: "2026-03-05" })]));
    const a = high.find((x) => x.id.includes("|fatura|card|2026-03"));
    assert.ok(a);
    assert.equal(a.level, "atencao");
    assert.match(a.text, /200% acima da média/);
    const near = run(snap([...base, tx("DEBIT", 125, "Compra", { date: "2026-03-05" })])); // +25%, mas só R$ 25
    assert.ok(!near.some((x) => x.id.includes("|fatura|")));
  } finally {
    mock.timers.reset();
  }
});

test("fatura paga em parte é crítica", () => {
  mock.timers.enable({ apis: ["Date"], now: new Date(NOW) });
  try {
    const s = snap([], { bills: { card: [{ id: "b", dueDate: "2026-03-17", billClosingDate: "2026-03-10", totalAmount: 400, minimumPaymentAmount: 40, payments: [{ amount: 100 }] }] } });
    const a = run(s).find((x) => x.id.includes("|parcial|card|2026-03"));
    assert.equal(a?.level, "critico");
    assert.match(a.text, /R\$100\.00 de R\$400\.00/);
  } finally {
    mock.timers.reset();
  }
});

test("fatura que não confere com o banco (acima de R$ 1) e cobrança duplicada avisam", () => {
  mock.timers.enable({ apis: ["Date"], now: new Date(NOW) });
  try {
    const bills = (total) => ({ card: [{ id: "b", dueDate: "2026-03-25", billClosingDate: "2026-03-08", totalAmount: total, minimumPaymentAmount: 40, payments: [] }] });
    const buys = [tx("DEBIT", 100, "Loja A", { meta: { billId: "b" } }), tx("DEBIT", 50, "Loja B", { meta: { billId: "b" } })];
    const wrong = run(snap(buys, { bills: bills(160.5) })).find((x) => x.id.includes("|confere|card|2026-03"));
    assert.ok(wrong);
    assert.match(wrong.text, /cobra R\$160\.50 e as compras somam R\$150\.00 \(diferença de R\$10\.50\)/);
    assert.ok(!run(snap(buys, { bills: bills(150.4) })).some((x) => x.id.includes("|confere|"))); // 40 centavos
    assert.ok(!run(snap(buys, { bills: bills(150) })).some((x) => x.id.includes("|confere|")));
    const twice = [...buys, { ...buys[0], id: "outra" }];
    const dup = run(snap(twice, { bills: bills(250) })).find((x) => x.id.includes("|duplicada|"));
    assert.ok(dup);
    assert.match(dup.text, /Loja A, R\$100\.00 2 vezes/);
  } finally {
    mock.timers.reset();
  }
});

test("fatura que vence em até 3 dias entra; faltando mais que isso, não", () => {
  mock.timers.enable({ apis: ["Date"], now: new Date(NOW) });
  try {
    const bill = (due) => ({ id: "b", dueDate: due, billClosingDate: "2026-03-03", totalAmount: 400, minimumPaymentAmount: 40, payments: [] });
    const soon = run(snap([], { bills: { card: [bill("2026-03-12")] } }));
    assert.ok(soon.some((x) => x.id.includes("|vence|card|2026-03-12") && /em 2 dias/.test(x.text)));
    const later = run(snap([], { bills: { card: [bill("2026-03-17")] } }));
    assert.ok(!later.some((x) => x.id.includes("|vence|")));
  } finally {
    mock.timers.reset();
  }
});

test("orçamento: 80% avisa, 100% é crítico, e o id muda de degrau para avisar de novo", () => {
  mock.timers.enable({ apis: ["Date"], now: new Date("2026-03-31T15:00:00Z") }); // fim do mês: sem aviso de ritmo
  try {
    const budgets = { category: { compras: 1000 }, card: {} };
    const at = (n) => run(snap([tx("DEBIT", n, "Loja")]), budgets, "2026-03").filter((x) => x.id.includes("|orcamento|"));
    assert.deepEqual(at(700), []);
    const [a80] = at(850);
    assert.equal(a80.level, "atencao");
    assert.match(a80.id, /\|orcamento\|category\|compras\|80$/);
    assert.match(a80.text, /85%/);
    const [a100] = at(1100);
    assert.equal(a100.level, "critico");
    assert.match(a100.id, /\|100$/);
  } finally {
    mock.timers.reset();
  }
});

test("orçamento: ritmo à frente do mês avisa antes de 80%, só no mês atual", () => {
  mock.timers.enable({ apis: ["Date"], now: new Date("2026-03-10T15:00:00Z") }); // 10/31 do mês
  try {
    const budgets = { category: { compras: 1000 }, card: {} };
    const s = snap([tx("DEBIT", 600, "Loja")]);
    const w = run(s, budgets).find((x) => x.id.includes("|ritmo|"));
    assert.ok(w);
    assert.match(w.text, /60%/);
    assert.ok(!run(s, budgets, "2026-02").some((x) => x.id.includes("|ritmo|"))); // mês passado
  } finally {
    mock.timers.reset();
  }
});

test("assinatura cancelada que volta a cobrar é crítica; IOF com compra em outra moeda é info", () => {
  mock.timers.enable({ apis: ["Date"], now: new Date(NOW) });
  try {
    const s = snap(
      [
        tx("DEBIT", 30, "Streaming", { date: "2026-03-08" }),
        { ...tx("DEBIT", 50, "Loja Exterior", { date: "2026-03-04" }), currencyCode: "USD" },
        tx("DEBIT", 1.9, "IOF", { date: "2026-03-04", category: "Tax on financial operations" }),
      ],
      { recurring: { streaming: { status: "cancelada", name: "Streaming", last: "2026-02-08" } } },
    );
    const out = run(s);
    const back = out.find((x) => x.id.includes("|voltou|streaming|2026-03-08"));
    assert.equal(back?.level, "critico");
    const iof = out.find((x) => x.id.endsWith("|iof"));
    assert.equal(iof?.level, "info");
    assert.match(iof.text, /1 compra\(s\) em outra moeda: R\$50\.00, mais R\$1\.90 de IOF/);
  } finally {
    mock.timers.reset();
  }
});

test("ordem: crítico, atenção, info; id sempre leva o mês", () => {
  mock.timers.enable({ apis: ["Date"], now: new Date(NOW) });
  try {
    const s = snap([{ ...tx("DEBIT", 50, "Loja Exterior", { date: "2026-03-04" }), currencyCode: "USD" }, tx("DEBIT", 1.9, "IOF", { date: "2026-03-04", category: "Tax on financial operations" })], {
      items: [{ id: "i", status: "LOGIN_ERROR", connector: { name: "Banco" } }],
      accounts: [{ ...card, itemId: "i" }, { id: "bank", type: "BANK", name: "Conta", balance: 0 }],
    });
    const out = run(s);
    assert.deepEqual(out.map((a) => a.level), ["critico", "info"]);
    assert.ok(out.every((a) => a.id.startsWith("2026-03|")));
    assert.deepEqual(ids(out), ["conexao|i", "iof"]);
  } finally {
    mock.timers.reset();
  }
});

test("budgetUsage: ordena pelo mais perto de estourar e não deixa cartão ficar negativo", () => {
  const s = snap([
    tx("DEBIT", 90, "Loja", { meta: { billForecastDate: "2026-03", cardNumber: "1111" } }),
    tx("CREDIT", -500, "Estorno grande", { meta: { billForecastDate: "2026-03", cardNumber: "2222" } }),
  ]);
  const u = budgetUsage(s, { category: { compras: 1000 }, card: { 1111: 100, 2222: 100 } }, "2026-03");
  assert.deepEqual(u.map((x) => [x.kind, x.key, x.spent]), [["card", "1111", 90], ["category", "compras", 0], ["card", "2222", 0]]);
});
