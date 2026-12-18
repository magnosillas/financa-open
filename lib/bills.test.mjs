// node --test lib/bills.test.mjs
import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({ resolve: (id, ctx, next) => next(/^\.\/\w+$/.test(id) ? `${id}.ts` : id, ctx) });
const { billMonth, cardBill, duplicateCharges, reconcile } = await import("./bills.ts");

const cents = (n) => Math.round(n * 100) / 100;
const card = { id: "card", type: "CREDIT", balance: 999 };
const on = (type, amount, category, description, meta, date = "2026-02-10") => ({
  id: `${description}-${date}`, accountId: "card", type, amount, category, description, status: "POSTED",
  date: `${date}T12:00:00.000Z`, creditCardMetadata: meta,
});
const bill = (id, month, totalAmount, paid = []) => ({
  id, dueDate: `${month}-17`, billClosingDate: `${month}-10`, totalAmount, minimumPaymentAmount: 10, payments: paid.map((amount) => ({ amount })),
});

// Fatura de fevereiro como o banco fecha: anterior − pagamentos + compras + IOF − estornos.
const feb = (total, paid) => ({
  accounts: [card],
  bills: { card: [bill("b1", "2026-01", 100, [100]), bill("b2", "2026-02", total, paid)] },
  transactions: [
    on("CREDIT", -100, "Credit card payment", "Pagamento", { billId: "b1", billForecastDate: "2026-02" }, "2026-01-17"),
    on("DEBIT", 150, "Shopping", "Loja", { billId: "b2" }),
    on("DEBIT", 40, "Shopping", "Compra fora", { billId: "b2" }), // já em reais (amountInAccountCurrency)
    on("DEBIT", 1.55, "Tax on financial operations", "IOF", { billId: "b2" }),
    on("CREDIT", -20, "Shopping", "Estorno", { billId: "b2" }),
  ],
});

test("fatura: compras, IOF e estorno batem com o total do banco (diferença zero)", () => {
  mock.timers.enable({ apis: ["Date"], now: new Date("2026-03-05T15:00:00Z") });
  try {
    const b = cardBill(feb(171.55, [171.55]), card, "2026-02");
    assert.deepEqual(
      [b.summary.previous, b.summary.payments, cents(b.summary.purchases), b.summary.charges, b.summary.credits],
      [100, 100, 190, 1.55, 20],
    );
    assert.equal(cents(b.spend), 171.55);
    assert.equal(cents(b.gap), 0);
    assert.equal(b.status, "paga");
    assert.equal(b.official, true);
  } finally {
    mock.timers.reset();
  }
});

test("fatura: compra que falta na lista aparece como diferença", () => {
  mock.timers.enable({ apis: ["Date"], now: new Date("2026-03-05T15:00:00Z") });
  try {
    const b = cardBill(feb(180, []), card, "2026-02");
    assert.equal(cents(b.gap), 8.45); // o banco cobra 180, a lista soma 171,55
    assert.equal(b.status, "fechada");
  } finally {
    mock.timers.reset();
  }
});

test("fatura: pagamento parcial, 1% de folga e pagamento adiantado", () => {
  mock.timers.enable({ apis: ["Date"], now: new Date("2026-03-05T15:00:00Z") });
  try {
    assert.equal(cardBill(feb(171.55, [50]), card, "2026-02").status, "parcial");
    assert.equal(cardBill(feb(171.55, [170]), card, "2026-02").status, "paga"); // centavos de desconto na quitação
    // Pagou 400 antes de a fatura de março existir: o que passa do anterior vira adiantado.
    const s = feb(171.55, [171.55]);
    s.transactions.push(on("CREDIT", -400, "Credit card payment", "Pagamento", {}, "2026-03-02"));
    s.transactions.push(on("DEBIT", 120, "Shopping", "Loja nova", { billForecastDate: "2026-03" }, "2026-03-03"));
    const mar = cardBill(s, card, "2026-03");
    assert.equal(mar.official, false);
    assert.equal(mar.prepaid, 400 - 171.55);
    assert.equal(mar.status, "adiantada");
    assert.equal(mar.total, 0);
    assert.equal(mar.spend, 120); // o gasto continua visível mesmo com a fatura zerada
  } finally {
    mock.timers.reset();
  }
});

test("pagamento cai na fatura em que foi feito; compra segue o billId", () => {
  const s = feb(171.55, []);
  const [pay, shop] = s.transactions;
  assert.equal(billMonth(s, pay), "2026-02");
  assert.equal(billMonth(s, shop), "2026-02");
  assert.equal(billMonth(s, on("DEBIT", 5, "Shopping", "Sem fatura", { billForecastDate: "2026-04" })), "2026-04");
  assert.equal(billMonth(s, on("DEBIT", 5, "Shopping", "Sem nada", undefined)), null);
});

test("sem fatura do banco: a anterior no prazo não vira saldo devedor", () => {
  const s = { accounts: [card], bills: { card: [bill("b1", "2026-01", 100)] }, transactions: [on("DEBIT", 70, "Shopping", "Loja", { billForecastDate: "2026-02" })] };
  mock.timers.enable({ apis: ["Date"], now: new Date("2026-01-12T15:00:00Z") });
  try {
    assert.equal(cardBill(s, card, "2026-02").total, 70); // janeiro vence dia 17: ainda no prazo
    mock.timers.setTime(new Date("2026-01-20T15:00:00Z").getTime());
    assert.equal(cardBill(s, card, "2026-02").total, 170); // venceu sem pagar: passa para fevereiro
  } finally {
    mock.timers.reset();
  }
});

test("conferência: confere, diferença pequena não alerta, acima de R$ 1 alerta, sem fatura do banco não compara", () => {
  mock.timers.enable({ apis: ["Date"], now: new Date("2026-03-05T15:00:00Z") });
  try {
    assert.equal(reconcile(cardBill(feb(171.55, [171.55]), card, "2026-02")).ok, true);
    assert.equal(reconcile(cardBill(feb(171.55, [171.55]), card, "2026-02")).alert, false);
    const cent = reconcile(cardBill(feb(171.85, []), card, "2026-02")); // 30 centavos
    assert.equal(cent.ok, false);
    assert.equal(cent.alert, false);
    const big = reconcile(cardBill(feb(180, []), card, "2026-02"));
    assert.equal(big.alert, true);
    assert.equal(cents(big.gap), 8.45);
    const over = reconcile(cardBill(feb(150, []), card, "2026-02")); // lista soma mais que o banco
    assert.equal(over.alert, true);
    assert.ok(over.gap < 0);
    assert.equal(reconcile(cardBill(feb(171.55, []), card, "2026-04")), null); // abril: sem fatura do banco
  } finally {
    mock.timers.reset();
  }
});

test("cobrança duplicada: mesmo cartão, dia, valor e descrição; parcelas e cartões diferentes não", () => {
  const a = (id, extra = {}) => ({ ...on("DEBIT", 59.9, "Shopping", "Loja Exemplo", { billId: "b2" }), id, ...extra });
  const dups = duplicateCharges([a("1"), a("2"), a("3", { amount: 10 }), a("4", { accountId: "outro" }), a("5", { date: "2026-02-11T12:00:00.000Z" }), a("6", { type: "CREDIT" })]);
  assert.deepEqual(dups.map((d) => [d.description, d.amount, d.date, d.count, d.ids]), [["Loja Exemplo", 59.9, "2026-02-10", 2, ["1", "2"]]]);
  assert.deepEqual(duplicateCharges([a("1"), a("2", { description: "Loja Exemplo 2/3" })]), []);
  assert.deepEqual(duplicateCharges([a("1")]), []);
});
