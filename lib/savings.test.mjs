// node --test lib/savings.test.mjs
import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({ resolve: (id, ctx, next) => next(/^\.\/\w+$/.test(id) ? `${id}.ts` : id, ctx) });
mock.timers.enable({ apis: ["Date"], now: new Date("2027-01-02T12:00:00Z") });
const { savingsMoves, savingsReport } = await import("./savings.ts");
const { monthly } = await import("./analytics.ts");

const tx = (accountId, type, amount, category, description, day, extra = {}) =>
  ({ accountId, type, amount, category, description, status: "POSTED", date: `${day}T12:00:00.000Z`, ...extra });
const snap = (transactions) => ({
  accounts: [{ id: "a", type: "BANK", bankData: { reservedBalances: [{ identification: "b", name: "Viagem", availableAmounts: [{ amount: 300 }] }] } }, { id: "c", type: "CREDIT" }],
  items: [], investments: [], loans: [], bills: {}, categories: [], errors: [], transactions,
});
const norm = (v) => v.replace(/\u00a0/g, " ");

const s = snap([
  tx("a", "CREDIT", 1000, "Salary", "Salário", "2026-10-05"),
  tx("a", "DEBIT", -200, "Same person transfer", "Dinheiro reservado Viagem", "2026-11-03"),
  tx("a", "CREDIT", 50, "Same person transfer", "Dinheiro retirado Viagem", "2026-11-20"),
  tx("a", "CREDIT", 100, "Same person transfer", "Dinheiro reservado Viagem", "2026-12-01"), // banco que manda o guardado como crédito
  tx("a", "DEBIT", -300, "Fixed income", "Aplicação RDB", "2026-12-02"),
  tx("a", "CREDIT", 80, "Fixed income", "Resgate de aplicação RDB", "2026-12-10"),
  tx("a", "DEBIT", -40, "Investments", "Fundo XP", "2026-12-11"), // sem palavra: vale o tipo
  // Fora da conta: Pix entre contas, fatura, loja com "Reserva" no nome, boleto que o banco chamou de investimento, categoria trocada pelo usuário e data futura.
  tx("a", "DEBIT", -70, "Same person transfer - PIX", "Pix enviado", "2026-12-05"),
  tx("c", "CREDIT", -500, "Credit card payment", "Pagamento recebido", "2026-12-06"),
  tx("c", "DEBIT", 90, "Clothing", "Reserva", "2026-12-07"),
  tx("a", "DEBIT", -60, "Investments", "Pagamento efetuado|BANCO X", "2026-12-09", { operationType: "BOLETO" }),
  tx("a", "DEBIT", -25, "g:mercado", "Aplicação RDB", "2026-12-08", { bankCategory: "Fixed income" }),
  tx("a", "DEBIT", -999, "Fixed income", "Aplicação RDB", "2027-01-20"),
]);

test("soma guardado e retirado por mês, com média dos meses fechados, e não mexe nos totais", () => {
  const r = norm(savingsReport(s));
  assert.match(r, /2026-10: guardou R\$ 0,00/);
  assert.match(r, /2026-11: guardou R\$ 200,00, retirou R\$ 50,00, líquido R\$ 150,00/);
  assert.match(r, /2026-12: guardou R\$ 440,00, retirou R\$ 80,00/);
  assert.match(r, /2027-01 \(mês em andamento\): guardou R\$ 0,00/);
  assert.match(r, /Total do período: guardou R\$ 640,00, retirou R\$ 130,00/);
  assert.match(r, /em andamento: líquido R\$ 170,00 .*retiradas, R\$ 213,33/); // (640 - 130) / 3 e 640 / 3 meses fechados
  assert.doesNotMatch(r, /Movimentos do mês/);
  assert.match(r, /Saldo atual: Viagem R\$ 300,00/);
  assert.deepEqual(monthly(s).find((m) => m.month === "2026-11"), { month: "2026-11", income: 0, expense: 0 });
});

test("as duas pontas do mesmo movimento contam uma vez; dois iguais no dia contam duas", () => {
  const leg = (type, description, amount = 100) => tx("a", type, type === "DEBIT" ? -amount : amount, "Same person transfer", description, "2026-12-01");
  const names = (...txs) => savingsMoves(snap(txs)).map((m) => [m.name, m.into]);
  const inn = [leg("DEBIT", "Dinheiro reservado Viagem"), leg("CREDIT", "Dinheiro reservado")]; // só uma das pontas traz o nome
  assert.deepEqual(names(...inn), [["Dinheiro reservado Viagem", true]]);
  assert.deepEqual(names(leg("DEBIT", "Dinheiro retirado"), leg("CREDIT", "Dinheiro retirado Viagem")), [["Dinheiro retirado Viagem", false]]);
  assert.equal(names(...inn, ...inn).length, 2);
  assert.equal(names(inn[0], inn[0]).length, 2);
  // Tirar de uma caixinha e pôr em outra, ou valores diferentes, não é par.
  assert.equal(names(leg("CREDIT", "Dinheiro retirado Viagem"), leg("DEBIT", "Dinheiro reservado Casa")).length, 2);
  assert.equal(names(inn[0], leg("CREDIT", "Dinheiro reservado", 90)).length, 2);
});

test("filtro por nome; sem achar, mostra tudo e avisa; sem nomes na versão privada; sem movimento, diz", () => {
  assert.match(norm(savingsReport(s, { filter: "viagem" })), /Total do período: guardou R\$ 300,00/);
  const miss = norm(savingsReport(s, { filter: "caixinha" }));
  assert.match(miss, /Nenhum movimento tem "caixinha"/);
  assert.match(miss, /guardou R\$ 640,00/);
  assert.doesNotMatch(savingsReport(s, { names: false }), /Viagem|RDB/);
  assert.match(savingsReport(snap([])), /Nenhum movimento/);
});

test("um mês só lista cada movimento com o dia e soma igual ao total", () => {
  const r = norm(savingsReport(s, { months: 1, until: "2026-12" }));
  assert.match(r, /Total do período: guardou R\$ 440,00, retirou R\$ 80,00/);
  assert.match(r, /2026-12-01 \| guardou R\$ 100,00 \| Dinheiro reservado Viagem/);
  assert.match(r, /2026-12-10 \| retirou R\$ 80,00/);
  assert.equal(r.match(/^- 2026-12-\d\d \|/gm).length, 4);
  assert.doesNotMatch(savingsReport(s, { months: 1, until: "2026-12", names: false }), /Movimentos do mês/);
});
