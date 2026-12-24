// node --test lib/outlook.test.mjs
import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({ resolve: (id, ctx, next) => next(/^\.\/\w+$/.test(id) ? `${id}.ts` : id, ctx) });
const { cashOutlook, categoryOutlook, monthIncome, recurringIncome } = await import("./outlook.ts");

const tx = (accountId, type, amount, date, description, extra = {}) => ({
  id: `${description}-${date}`, accountId, type, amount, date: `${date}T12:00:00.000Z`, description, status: "POSTED", ...extra,
});
const salary = (date) => tx("bank", "CREDIT", 5000, date, "Salario Empresa", { category: "Salary" });
const spend = (date, amount, name, group = "mercado") => tx("bank", "DEBIT", -amount, date, name, { category: "Groceries", group });

const base = () => ({
  accounts: [{ id: "bank", type: "BANK", balance: 1000 }, { id: "card", type: "CREDIT", balance: 0 }],
  bills: { card: [{ id: "b1", dueDate: "2026-12-25", billClosingDate: "2026-12-18", totalAmount: 300, minimumPaymentAmount: 5, payments: [] }] },
  items: [], loans: [], investments: [],
  transactions: [
    salary("2026-10-20"), salary("2026-11-20"),
    spend("2026-09-15", 300, "Padaria Sol"), spend("2026-10-15", 310, "Feira Verde"), spend("2026-11-15", 300, "Acougue Boi"),
  ],
});

test("salário que se repete todo mês é esperado até o fim do mês", () => {
  const [pay] = recurringIncome(base(), "2026-12-10");
  assert.equal(pay.amount, 5000);
  assert.equal(pay.next, "2026-12-20");
  assert.equal(pay.expected, true);
  // Já caiu neste mês: não conta de novo.
  const got = base();
  got.transactions.push(salary("2026-12-05"));
  assert.equal(recurringIncome(got, "2026-12-10")[0].expected, false);
  // Uma entrada só não é recorrente.
  const once = base();
  once.transactions = once.transactions.filter((t) => t.date.slice(0, 7) !== "2026-10" || t.amount < 0);
  assert.equal(recurringIncome(once, "2026-12-10").length, 0);
});

test("entrada prevista para data que já passou não é esperada nem somada", () => {
  // Última entrada em 13/11: prevista para 13/12, e hoje é 18/12.
  const s = base();
  s.transactions = [tx("bank", "CREDIT", 1000, "2026-10-13", "Transferencia Recebida"), tx("bank", "CREDIT", 1000, "2026-11-13", "Transferencia Recebida")];
  const [inc] = recurringIncome(s, "2026-12-18");
  assert.equal(inc.next, "2026-12-13");
  assert.equal(inc.expected, false);
  assert.equal(cashOutlook(s, s, "2026-12-18").incoming, 0);
  // No próprio dia ainda conta.
  assert.equal(recurringIncome(s, "2026-12-13")[0].expected, true);
});

test("saldo no fim do mês: saldo + salário − fatura − gasto de débito do resto do mês", () => {
  mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-10T15:00:00Z") });
  try {
    const s = base();
    const o = cashOutlook(s, s, "2026-12-10");
    assert.equal(o.daysLeft, 21);
    assert.equal(o.incoming, 5000);
    assert.equal(o.billsTotal, 300);
    assert.equal(o.perDay, 10); // 910 em 91 dias
    assert.equal(o.daily, 210);
    assert.equal(o.balance, 1000 + 5000 - 300 - 210);
    // Sem o salário esperado, falta.
    s.transactions = s.transactions.filter((t) => t.amount < 0);
    assert.equal(cashOutlook(s, s, "2026-12-10").balance, 1000 - 300 - 210);
  } finally {
    mock.timers.reset();
  }
});

test("projeção por categoria: gasto + média diária dos 3 meses nos dias que faltam", () => {
  mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-10T15:00:00Z") });
  try {
    const s = base();
    s.transactions.push(spend("2026-12-03", 100, "Emporio Lua"));
    const [m] = categoryOutlook(s, { category: { mercado: 500 }, card: {} }, "2026-12-10");
    assert.equal(m.spent, 100);
    assert.equal(Math.round(m.projected), 310); // 100 + 10/dia × 21
    assert.equal(m.over, false);
    const [tight] = categoryOutlook(s, { category: { mercado: 250 }, card: {} }, "2026-12-10");
    assert.equal(tight.over, true);
  } finally {
    mock.timers.reset();
  }
});

test("entradas do mês: recebido como na Home, e recorrente com outra descrição não conta em dobro", () => {
  const s = base();
  // Salário de dezembro já caiu, com descrição diferente da dos meses anteriores.
  s.transactions.push(tx("bank", "CREDIT", 4900, "2026-12-04", "Pagamento Dezembro", { category: "Salary" }));
  const r = monthIncome(s, "2026-12", "2026-12-10");
  assert.equal(r.received, 4900);
  assert.equal(r.expected, 0);
  assert.equal(r.total, 4900);
  // Sem entrada no mês, o salário esperado entra; mês passado não tem esperado.
  const before = monthIncome(base(), "2026-12", "2026-12-10");
  assert.equal(before.received, 0);
  assert.equal(before.expected, 5000);
  assert.equal(monthIncome(base(), "2026-11", "2026-12-10").expected, 0);
  assert.equal(monthIncome(base(), "2026-11", "2026-12-10").received, 5000);
});

test("saldo no fim do mês: salário que já caiu com outra descrição não soma de novo; fatura paga em parte desconta só o resto", () => {
  mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-10T15:00:00Z") });
  try {
    const s = base();
    s.transactions.push(tx("bank", "CREDIT", 4900, "2026-12-04", "Pagamento Dezembro", { category: "Salary" }));
    s.bills.card[0].payments = [{ amount: 120 }];
    const o = cashOutlook(s, s, "2026-12-10");
    assert.equal(o.incoming, 0);
    assert.equal(o.billsTotal, 180);
  } finally {
    mock.timers.reset();
  }
});
