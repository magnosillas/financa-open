// node --test lib/analytics.test.mjs
import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

// O Node exige extensão nos imports; o código do app usa sem.
registerHooks({ resolve: (id, ctx, next) => next(/^\.\/\w+$/.test(id) ? `${id}.ts` : id, ctx) });
const { byCategory, monthly } = await import("./analytics.ts");
const { cardBill } = await import("./bills.ts");

const tx = (accountId, type, amount, category, extra = {}) => ({
  accountId, type, amount, category, description: "x", status: "POSTED", date: "2026-01-10T12:00:00.000Z", ...extra,
});

test("estorno abate gasto; pendente conta; interna e futura ficam fora", () => {
  const s = {
    accounts: [{ id: "bank", type: "BANK" }, { id: "card", type: "CREDIT" }],
    transactions: [
      tx("bank", "CREDIT", 1000, "Salary"),
      tx("bank", "DEBIT", -300, "Transfer - Internal"),
      tx("card", "DEBIT", 200, "Shopping"),
      tx("card", "CREDIT", -50, "Shopping"),
      tx("card", "CREDIT", -500, "Credit card payment"),
      tx("card", "CREDIT", -10, "Clothing"),
      tx("card", "DEBIT", 70, "Shopping", { status: "PENDING" }),
      tx("card", "DEBIT", 99, "Shopping", { date: "2999-01-10T12:00:00.000Z" }),
    ],
  };
  assert.deepEqual(monthly(s), [{ month: "2026-01", income: 1000, expense: 210 }]);
  assert.deepEqual(byCategory(s, "2026-01").map((c) => [c.name, c.total]), [["Compras", 210]]);
});

test("fatura: anterior − pagamentos + compras − estornos; parte não paga passa adiante", () => {
  const meta = (creditCardMetadata, extra) => ({ creditCardMetadata, ...extra });
  const buy = (amount, m) => tx("card", "DEBIT", amount, "Shopping", meta(m));
  const pay = (amount, date, m = {}) => tx("card", "CREDIT", -amount, "Credit card payment", meta(m, { date }));
  const bill = (id, month, totalAmount, paid) => ({ id, dueDate: `${month}-17`, billClosingDate: `${month}-12`, totalAmount, minimumPaymentAmount: 5, payments: [{ amount: paid }] });
  const card = { id: "card", type: "CREDIT", balance: 999 };
  const s = {
    accounts: [card],
    bills: { card: [bill("b1", "2026-01", 100, 90), bill("b2", "2026-02", 60, 60)] },
    transactions: [
      pay(90, "2026-01-17", { billForecastDate: "2026-02", billId: "b1" }),
      buy(70, { billId: "b2" }),
      tx("card", "CREDIT", -20, "Shopping", meta({ billId: "b2" })),
      pay(60, "2026-02-17"),
      pay(120, "2026-03-01"),
      buy(300, { billForecastDate: "2026-03" }),
      buy(40, { billForecastDate: "2026-04" }),
    ],
  };
  mock.timers.enable({ apis: ["Date"], now: new Date("2026-03-05T15:00:00Z") });
  const pick = ({ total, prepaid, status, close, due }) => ({ total, prepaid, status, close, due });
  assert.deepEqual(pick(cardBill(s, card, "2026-02")), { total: 60, prepaid: 0, status: "paga", close: "2026-02-12", due: "2026-02-17" });
  assert.deepEqual(pick(cardBill(s, card, "2026-03")), { total: 180, prepaid: 120, status: "aberta", close: "2026-03-12", due: "2026-03-17" });
  assert.deepEqual(pick(cardBill(s, card, "2026-04")), { total: 40, prepaid: 0, status: "futura", close: "2026-04-12", due: "2026-04-17" });
  assert.equal(cardBill(s, card, "2026-02").gap, 0);
  assert.equal(cardBill(s, card, "2026-01").status, "parcial");
  // Fevereiro sem pagamento: só vira saldo devedor depois do vencimento.
  s.transactions = s.transactions.filter((t) => t.amount !== -60 && t.amount !== -120);
  assert.equal(cardBill(s, card, "2026-03").total, 360);
  mock.timers.setTime(new Date("2026-02-15T15:00:00Z").getTime());
  assert.equal(cardBill(s, card, "2026-03").total, 300);
  mock.timers.reset();
});

test("categoria: regra pega as parecidas, troca única vence, e a fatura não muda", async () => {
  const { applyRules, ruleKey } = await import("./rules.ts");
  assert.equal(ruleKey({ description: "Pop 15nov 23h47min" }), ruleKey({ description: "Pop 02dez 8h01min" }));
  assert.equal(ruleKey({ description: "99*" }), "99");
  assert.notEqual(ruleKey({ description: "99Food" }), ruleKey({ description: "99" }));

  const meta = { creditCardMetadata: { billForecastDate: "2026-01", cardNumber: "1111" } };
  const txs = [
    tx("card", "DEBIT", 10, "Services", { id: "a", ...meta, description: "Loja 1/2" }),
    tx("card", "DEBIT", 20, "Services", { id: "b", ...meta, description: "Loja 2/2" }),
    tx("card", "CREDIT", -30, "Credit card payment", { id: "c", ...meta, description: "Pagamento recebido" }),
  ];
  applyRules(txs, { overrides: { b: "Groceries", c: "Shopping" }, rules: [{ id: "r", match: "loja", category: "Pharmacy" }] });
  assert.deepEqual(txs.map((t) => t.category), ["Pharmacy", "Groceries", "Shopping"]);
  const card = { id: "card", type: "CREDIT" };
  assert.equal(cardBill({ accounts: [card], bills: {}, transactions: txs }, card, "2026-01").summary.payments, 30);
});

test("gastos de outra pessoa saem dos meus, e o orçamento acompanha", async () => {
  const { byOwner, onlyMine } = await import("./analytics.ts");
  const { budgetUsage } = await import("./budgets.ts");
  const on = (cardNumber) => ({ creditCardMetadata: { cardNumber } });
  const s = {
    accounts: [{ id: "bank", type: "BANK" }, { id: "card", type: "CREDIT" }],
    transactions: [tx("card", "DEBIT", 100, "Shopping", on("1111")), tx("card", "DEBIT", 40, "Shopping", on("2222")), tx("bank", "DEBIT", -5, "Shopping")],
  };
  const cards = { 2222: { owner: "Mãe" } };
  assert.deepEqual(byOwner(s.transactions.slice(0, 2), cards), [{ owner: "Eu", total: 100 }, { owner: "Mãe", total: 40 }]);
  assert.equal(monthly(onlyMine(s, cards))[0].expense, 105);
  assert.deepEqual(budgetUsage(onlyMine(s, cards), { category: { compras: 210 }, card: {} }, "2026-01"), [{ kind: "category", key: "compras", limit: 210, spent: 105 }]);
});

test("recorrente: mensal e ativo entra; parcela, encerrado e avulso ficam fora; previsão soma as partes", async () => {
  const { plusMonths, subscriptions } = await import("./recurring.ts");
  const { forecast } = await import("./forecast.ts");
  assert.equal(plusMonths("2026-01-31", 1), "2026-02-28");
  assert.equal(plusMonths("2026-12-15", 1), "2027-01-15");
  let id = 0;
  const on = (date, amount, description, extra = {}) => tx("card", "DEBIT", amount, "Shopping", { id: String(id++), date, description, ...extra });
  const s = {
    accounts: [{ id: "card", type: "CREDIT" }],
    transactions: [
      on("2026-03-20", 30, "Video"), on("2026-04-20", 30, "Video"), on("2026-05-20", 33, "Video"),
      on("2026-03-12", 50, "Loja 1/3"), on("2026-04-12", 50, "Loja 2/3"), on("2026-05-12", 50, "Loja 3/3"),
      on("2026-01-05", 10, "Antiga"), on("2026-02-05", 10, "Antiga"), on("2026-03-05", 10, "Antiga"),
      on("2026-05-01", 910, "Mercado"), on("2026-06-02", 100, "Mercado"), on("2026-06-25", 40, "Sofa 1/2"),
    ],
  };
  mock.timers.enable({ apis: ["Date"], now: new Date("2026-06-10T15:00:00Z") });
  assert.deepEqual(subscriptions(s).map((r) => [r.name, r.amount, r.previous, r.next]), [["Video", 33, 30, "2026-06-20"]]);
  const f = forecast(s);
  // Dia a dia: (910 + 10) em 92 dias = 10/dia, por 20 dias.
  assert.deepEqual([f.spent, f.installments, f.recurring, f.perDay, f.daysLeft, f.total], [100, 40, 33, 10, 20, 373]);
  mock.timers.reset();
});

test("resumo da IA: descarta tópico com valor que não está nos fatos", async () => {
  const { checkedBullets } = await import("./summary.ts");
  assert.deepEqual(checkedBullets("Resumo:\n- Gastou **R$ 10,00**\n- Deve R$ 99,00\n2. Sem valor", "Gastos: R$\u00a010,00."), ["Gastou R$ 10,00", "Sem valor"]);
});

test("grupos: escolha do usuário vence, loja corrige categoria vaga, fatura em débito automático é interna", async () => {
  const { classify, GROUPS, isInternal, pick, PLUGGY_GROUP } = await import("./categories.ts");
  const words = { transporte: ["99"], restaurantes: ["99food"], mercado: ["distribuidora*"], saude: ["farmacia*"] };
  const g = (description, category, extra) => classify(tx("bank", "DEBIT", -10, category, { description, ...extra }), words).group;
  assert.equal(g("Compra no débito|99* POP 10Jun 1", "Shopping"), "transporte");
  assert.equal(g("99", "Shopping"), "transporte");
  assert.equal(g("Loja Distribuidora 2/3", "Services"), "mercado");
  assert.equal(g("99Food", "Services"), "restaurantes");
  assert.equal(g("Compra no débito|FARMACIA DEHON", "Shopping"), "saude");
  assert.equal(g("Compra 1999 itens", "Shopping"), "compras");
  assert.equal(g("Amazon Br", "Bookstore"), "compras");
  assert.equal(g("Pix enviado Fulano", "Transfer - PIX"), "transferencias");
  assert.equal(g("99", "Shopping", { category: pick("pets"), bankCategory: "Shopping" }), "pets");
  assert.equal(g("Débito automático Fatura do cartão", null), "interno");
  assert.equal(isInternal(tx("bank", "DEBIT", -10, pick("mercado"), { bankCategory: "Same person transfer", description: "Resgate" })), false);
  assert.ok(Object.values(PLUGGY_GROUP).every((id) => GROUPS.some((x) => x.id === id)));
});

test("sincronizar guarda o que saiu dos 12 meses e aceita o que o banco apagou dentro deles", async () => {
  const { keepHistory } = await import("./merge.ts");
  const t = (id, date, accountId = "a") => ({ id, date: date + "T03:00:00.000Z", accountId });
  const bill = (id, dueDate) => ({ id, dueDate });
  const old = { accounts: [{ id: "a" }], transactions: [t("velha", "2025-12-15"), t("apagada", "2026-03-01"), t("igual", "2026-04-01"), t("mudou", "2025-12-14"), t("x", "2025-01-01", "sumiu")], bills: { a: [bill("b0", "2025-08-01"), bill("b1", "2025-10-01"), bill("b2", "2025-09-15")] } };
  const fresh = { accounts: [{ id: "a" }], transactions: [t("igual", "2026-04-01"), t("mudou", "2025-12-16")], bills: { a: [bill("b2", "2025-09-15")] } };
  const out = keepHistory(old, fresh, "2025-12-16");
  assert.deepEqual(out.transactions.map((x) => x.id), ["igual", "mudou", "velha"]);
  assert.deepEqual(out.bills.a.map((x) => x.id), ["b2", "b0"]);
  assert.deepEqual(keepHistory(out, fresh, "2025-12-16").transactions.length, 3);
});

test("voltar só aceita telas do app", async () => {
  const { parseBack, txHref } = await import("./links.ts");
  assert.equal(parseBack("/relatorios?mes=2026-12").label, "Relatórios");
  assert.equal(parseBack("/?mes=2026-12").href, "/?mes=2026-12");
  for (const v of ["//evil.com?mes=2026-12", "https://evil.com", "/outra?mes=2026-12", "/constructor?mes=2026-12", undefined]) assert.equal(parseBack(v), null);
  assert.equal(txHref({ mes: "2026-10", cat: "restaurantes", q: "" }), "/transacoes?mes=2026-10&cat=restaurantes");
});

test("recorrente que não veio para de ser previsto; marcado como cancelado avisa se voltar", async () => {
  const { recurring, subscriptions } = await import("./recurring.ts");
  const { alerts } = await import("./alerts.ts");
  let id = 0;
  const on = (date, description) => tx("card", "DEBIT", 26.9, "Shopping", { id: String(id++), date, description });
  const base = (lastUpdatedAt, ...extra) => ({
    items: [{ id: "i", lastUpdatedAt, status: "UPDATED" }], accounts: [{ id: "card", itemId: "i", type: "CREDIT", name: "c" }], bills: {}, errors: [],
    transactions: [on("2026-09-11", "Tube"), on("2026-10-09", "Tube"), on("2026-11-09", "Tube"), ...extra],
  });
  mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-16T15:00:00Z") });
  assert.equal(recurring(base("2026-12-15T15:00:00Z"))[0].state, "parada");
  assert.equal(subscriptions(base("2026-12-15T15:00:00Z")).length, 0);
  // Dados do banco velhos: a cobrança pode só não ter chegado.
  assert.equal(recurring(base("2026-12-12T15:00:00Z"))[0].state, "ativa");
  const mark = (status) => ({ tube: { status, name: "Tube", last: "2026-11-09" } });
  assert.equal(recurring({ ...base("2026-12-15T15:00:00Z"), recurring: mark("ignorar") }).length, 0);
  assert.equal(recurring({ ...base("2026-12-15T15:00:00Z"), recurring: mark("cancelada") })[0].state, "cancelada");
  const f = { brl: String, text: (v) => v, card: () => "", account: () => "", link: () => undefined };
  const warn = (s) => alerts({ s, view: s, cards: {} }, { category: {}, card: {} }, "2026-12", f).filter((a) => a.text.includes("voltou a cobrar")).length;
  assert.equal(warn({ ...base("2026-12-15T15:00:00Z"), recurring: mark("cancelada") }), 0);
  const back = { ...base("2026-12-15T15:00:00Z", on("2026-12-10", "Tube")), recurring: mark("cancelada") };
  assert.equal(warn(back), 1);
  assert.equal(recurring(back)[0].state, "ativa");
  mock.timers.reset();
});

test("dono: parcela herda o cartão da compra, estorno herda cartão e dono, loja vence cartão, avulsa vence loja", async () => {
  const { assignOwners } = await import("./owners.ts");
  const { ownerOf } = await import("./analytics.ts");
  const cards = { "1111": { owner: "Eu" }, "2222": { owner: "Mãe" } };
  const t = (id, type, date, amount, description, cardNumber, n, total) =>
    tx("c", type, amount, "Shopping", { id, date, description, creditCardMetadata: { cardNumber, installmentNumber: n, totalInstallments: total } });
  const all = [
    t("a1", "DEBIT", "2026-10-14", 258.54, "Loja A 1/3", "2222", 1, 3), t("a3", "DEBIT", "2026-12-14", 258.53, "Loja A 3/3", "1111", 3, 3),
    t("b1", "DEBIT", "2026-10-30", 53.79, "Curso 1/6", "2222", 1, 6), t("b2", "DEBIT", "2026-11-05", 53.79, "Curso 2/6", "2222", 2, 6),
    t("r", "CREDIT", "2026-11-06", -107.58, "Estorno de compra", "1111"),
    t("d1", "DEBIT", "2026-11-01", 10, "X", "2222"), t("d2", "DEBIT", "2026-11-02", 10, "Y", "1111"), t("amb", "CREDIT", "2026-11-03", -10, "Estorno de compra", "1111"),
    t("m1", "DEBIT", "2026-11-01", 5, "Loja Distribuidora", "1111"), t("m2", "DEBIT", "2026-11-02", 5, "Loja Distribuidora", "1111"), t("m3", "DEBIT", "2026-11-02", 6, "Lojancho", "1111"),
  ];
  assignOwners({ accounts: [{ id: "c", type: "CREDIT", number: "1111" }], transactions: all }, { overrides: { m2: "Eu" }, rules: [{ match: "loja", name: "Loja", owner: "Mãe" }] });
  const who = Object.fromEntries(all.map((x) => [x.id, ownerOf(x, cards)]));
  assert.deepEqual(who, { a1: "Mãe", a3: "Mãe", b1: "Mãe", b2: "Mãe", r: "Mãe", d1: "Mãe", d2: "Eu", amb: "Eu", m1: "Mãe", m2: "Eu", m3: "Eu" });
});

test("compra parcelada: soma as parcelas, completa as que faltam e usa a data mais antiga", async () => {
  const { purchaseOf } = await import("./installments.ts");
  const t = (n, total, date, amount, purchaseDate) =>
    tx("c", "DEBIT", amount, "Shopping", { date, description: "Loja " + n + "/" + total, creditCardMetadata: { installmentNumber: n, totalInstallments: total, purchaseDate } });
  const a = [t(1, 3, "2020-10-14", 258.54, "2020-10-14"), t(2, 3, "2020-11-05", 258.53, "2020-10-14"), t(3, 3, "2020-12-14", 258.53, "2020-12-14")];
  const all = purchaseOf(a[2], a);
  assert.deepEqual({ ...all, total: all.total.toFixed(2) }, { count: 3, launched: 3, total: "775.60", left: 0, exact: true, date: "2020-10-14" });
  const b = [t(2, 4, "2020-11-05", 10, "2020-10-01"), t(3, 4, "2999-12-05", 10, "2020-10-01")];
  const part = purchaseOf(b[0], [b[0]]);
  assert.deepEqual([part.total, part.left, part.launched, part.exact], [40, 20, 2, false]);
  assert.equal(purchaseOf(b[1], [b[1]]).launched, 2);
  assert.equal(purchaseOf(tx("c", "DEBIT", 10, "Shopping", {}), []), null);
});

test("cartão: número principal sem ramo da loja fica sem cartão; com ramo, com cartão próprio ou estorno de compra conhecida, não", async () => {
  const { assignOwners } = await import("./owners.ts");
  const { cardNumber } = await import("./analytics.ts");
  const t = (id, type, date, amount, description, cardNumber, payeeMCC, n, total) =>
    tx("c", type, amount, "Shopping", { id, date, description, creditCardMetadata: { cardNumber, payeeMCC, installmentNumber: n, totalInstallments: total } });
  const all = [
    t("ifd", "DEBIT", "2026-01-10", 18, "Ifd*X", "1111", 5812), t("orfa", "DEBIT", "2026-01-05", 100, "Loja 3/3", "1111", undefined, 3, 3),
    t("outra", "DEBIT", "2026-01-05", 7, "Y", "2222", 5999), t("est", "CREDIT", "2026-01-12", -18, "Estorno de compra", "1111"), t("solto", "CREDIT", "2026-01-12", -99, "Estorno de compra", "1111"),
  ];
  assignOwners({ accounts: [{ id: "c", type: "CREDIT", number: "1111" }], transactions: all }, { overrides: {}, rules: [] });
  assert.deepEqual(all.map(cardNumber), ["1111", null, "2222", "1111", null]);
});

const OFX = (txs) => `<OFX><CCACCTFROM><ACCTID>x</ACCTID></CCACCTFROM><DTSTART>20260105000000[-3:BRT]</DTSTART>
<DTEND>20260205000000[-3:BRT]</DTEND>${txs.map(([type, date, amount, id, memo]) => `<STMTTRN>
<TRNTYPE>${type}
<DTPOSTED>${date}000000[-3:BRT]
<TRNAMT>${amount}
<FITID>${id}
<MEMO>${memo}
</STMTTRN>`).join("\n")}<LEDGERBAL><BALAMT>-100.50</BALAMT></LEDGERBAL></OFX>`;

test("extrato OFX: lê, não repete o que a Pluggy tem, acrescenta o que falta e liga pelo código da compra", async () => {
  const { mergeStatements, parseOfx, setAccounts } = await import("./ofx.ts");
  const { assignOwners } = await import("./owners.ts");
  const { ownerOf } = await import("./analytics.ts");
  const p = (id, type, date, amount, description, cardNumber, payeeMCC, n, total) =>
    tx("c", type, amount, "Shopping", { id, date: date + "T12:00:00.000Z", description, creditCardMetadata: { cardNumber, payeeMCC, installmentNumber: n, totalInstallments: total } });
  const s = {
    accounts: [{ id: "c", type: "CREDIT", number: "1111" }], bills: { c: [{ id: "b1", billClosingDate: "2026-02-05", dueDate: "2026-02-12" }] },
    transactions: [
      p("p2", "DEBIT", "2026-01-20", 50, "Loja Boa 2/3", "1111", undefined, 2, 3), p("p3", "DEBIT", "2026-02-03", 50, "Loja Boa 3/3", "2222", 5999, 3, 3),
      p("a", "DEBIT", "2026-01-21", 4.7, "99*", "3333", 4121), p("b", "DEBIT", "2026-01-21", 4.7, "99*", "3333", 4121),
      p("e", "CREDIT", "2026-01-25", -50, "Estorno de compra", "1111"), p("n", "DEBIT", "2026-01-26", 30, "Fulano", "1111"),
    ],
  };
  const st = parseOfx(OFX([
    ["DEBIT", "20260105", "-50.01", "f1", "Loja Boa - Parcela 1/3"], ["DEBIT", "20260105", "-50.00", "f1", "Loja Boa - Parcela 2/3"], ["DEBIT", "20260203", "-50.00", "f1", "Loja Boa - Parcela 3/3"],
    ["DEBIT", "20260122", "-4.70", "f2", "99*"], ["DEBIT", "20260125", "-4.70", "f3", "99*"],
    ["CREDIT", "20260125", "50.00", "f1", 'Estorno de "Loja Boa"'], ["DEBIT", "20260126", "-30.00", "f4", "Fulano - NuPay"],
  ]));
  assert.deepEqual([st.start, st.end, st.balance, st.txs.length], ["2026-01-05", "2026-02-05", -100.5, 7]);
  setAccounts(s, [st]);
  assert.equal(st.accountId, "c");
  mergeStatements(s, [st, st]);
  const added = s.transactions.filter((t) => t.ofx);
  assert.deepEqual(added.map((t) => [t.description, t.amount, t.creditCardMetadata.billId]), [["Loja Boa 1/3", 50.01, "b1"]]);
  assignOwners(s, { overrides: {}, rules: [] }, { "2222": { owner: "Ana" } });
  const who = Object.fromEntries(s.transactions.map((t) => [t.ofx ? "p1" : t.id, ownerOf(t, { "2222": { owner: "Ana" } })]));
  assert.deepEqual(who, { p1: "Ana", p2: "Ana", p3: "Ana", a: "Eu", b: "Eu", e: "Ana", n: "Eu" });
  assert.throws(() => parseOfx("oi"));
});

test("aprende por loja: categoria aplica, dono só sugere; com 1 exemplo ou divididos nem sugere", async () => {
  const { assignOwners } = await import("./owners.ts");
  const { applyRules, assignGroups } = await import("./rules.ts");
  const t = (id, description, cardNumber, category = "Services") =>
    tx("c", "DEBIT", 10, category, { id, description, creditCardMetadata: { cardNumber, payeeMCC: cardNumber === "1111" ? undefined : 1 } });
  const all = [t("1", "Boa Ltda", "2222", "Groceries"), t("2", "Boa Ltda", "2222", "Groceries"), t("3", "Boa Ltda", "1111"), t("4", "Nova", "2222"), t("5", "Nova", "1111"),
    t("6", "Mista", "2222"), t("7", "Mista", "3333"), t("8", "Mista", "1111"), t("9", "Marcada", "1111"), t("10", "Marcada", "1111"), t("11", "Marcada", "1111")];
  assignOwners({ accounts: [{ id: "c", type: "CREDIT", number: "1111" }], transactions: all }, { overrides: { 9: "Ana", 10: "Ana" }, rules: [] }, { "2222": { owner: "Ana" } });
  applyRules(all, { overrides: { 9: "g:pets", 10: "g:pets" }, rules: [] });
  assignGroups(all, {});
  const by = Object.fromEntries(all.map((x) => [x.id, x]));
  assert.deepEqual(["3", "5", "8", "11"].map((i) => [by[i].owner, !!by[i].ownerOpen]), [[undefined, true], [undefined, true], [undefined, true], [undefined, true]]);
  assert.deepEqual(["3", "5", "8", "11"].map((i) => by[i].ownerHint?.owner), ["Ana", undefined, undefined, "Ana"]);
  // Cartão conhecido vence a regra da loja; sem cartão, vale a regra.
  const two = [t("a", "Boa", "2222"), t("b", "Boa", "1111")];
  assignOwners({ accounts: [{ id: "c", type: "CREDIT", number: "1111" }], transactions: two }, { overrides: {}, rules: [{ match: "boa", name: "Boa", owner: "Bia" }] }, { "2222": { owner: "Ana" } });
  assert.deepEqual(two.map((x) => x.owner ?? "cartão"), ["cartão", "Bia"]);
  assert.deepEqual(["3", "5", "11"].map((i) => by[i].group), ["mercado", "outros", "pets"]);
});

test("extrato OFX: compras iguais em dias próximos casam todas, sem duplicar", async () => {
  const { mergeStatements, parseOfx } = await import("./ofx.ts");
  const days = ["01", "11"], late = ["11", "20"];
  const s = { accounts: [{ id: "c", type: "CREDIT" }], bills: {}, transactions: days.map((d) => tx("c", "DEBIT", 4.7, "Shopping", { id: d, description: "99*", date: `2026-01-${d}T12:00:00.000Z` })) };
  const st = { ...parseOfx(OFX(late.map((d, i) => ["DEBIT", "202601" + d, "-4.70", "z" + i, "99*"]))), accountId: "c" };
  mergeStatements(s, [st]);
  assert.equal(s.transactions.length, 2);
});

test("pessoas: nome troca sem perder marcação; desligado ou sozinho, tudo é do usuário", async () => {
  const { checkPeople, isSplit, ownersIn, ownersOut, withOwners } = await import("./people.ts");
  const p = { split: true, people: [{ id: "1", name: "Zé", me: true, cards: ["1111"] }, { id: "2", name: "Ana", cards: ["2222"] }] };
  const saved = { overrides: { a: "2", b: "1", c: "apagada" }, rules: [{ match: "x", name: "X", owner: "2" }] };
  const read = ownersIn(p, saved);
  assert.deepEqual([read.overrides, read.rules[0].owner], [{ a: "Ana", b: "Eu" }, "Ana"]);
  assert.deepEqual(ownersOut(p, read).overrides, { a: "2", b: "1" });
  assert.throws(() => ownersOut(p, { overrides: { a: "Bia" }, rules: [] }));
  assert.deepEqual(withOwners(p, { 2222: { name: "azul", owner: "velho" } }), { 1111: { owner: "Eu" }, 2222: { name: "azul", owner: "Ana" } });
  for (const off of [{ ...p, split: false }, { ...p, people: p.people.slice(0, 1) }]) {
    assert.equal(isSplit(off), false);
    assert.deepEqual(withOwners(off, { 2222: { name: "azul" } }), { 2222: { name: "azul" } });
  }
  assert.throws(() => checkPeople({ ...p, people: [p.people[0], { ...p.people[1], name: "zé" }] }));
  assert.throws(() => checkPeople({ ...p, people: [p.people[0], { ...p.people[1], name: "eu" }] }));
});

test("transferência entre contas próprias: par de valor, mesmo CPF e lista do usuário saem dos gastos; aluguel fica", async () => {
  const { markTransfers } = await import("./transfers.ts");
  const { monthly } = await import("./analytics.ts");
  const d = (day, amount, extra = {}) => tx("itau", "DEBIT", amount, "Transfer - PIX", { date: `2026-01-${day}T12:00:00.000Z`, ...extra });
  const s = {
    accounts: [{ id: "itau", type: "BANK" }, { id: "mp", type: "CREDIT" }, { id: "nu", type: "BANK" }],
    transactions: [
      tx("itau", "CREDIT", 2500, "Salary"),
      d("05", -800),                                                              // aluguel: gasto
      d("10", -300),                                                              // fatura do cartão pago por Pix
      tx("mp", "CREDIT", -300, "Other", { date: "2026-01-11T12:00:00.000Z" }),
      d("12", -200),                                                              // para a conta no Nubank
      tx("nu", "CREDIT", 200, "Transfers", { date: "2026-01-12T12:00:00.000Z" }),
      d("14", -150, { paymentData: { payer: { documentNumber: { value: "111" } }, receiver: { documentNumber: { value: "111" } } } }),
      d("15", -90, { description: "Pix enviado Maria Silva" }),                   // conta dela, pela lista
      d("16", -60),                                                               // Pix a terceiro: gasto
    ],
  };
  markTransfers(s, { match: ["maria silva"] });
  assert.deepEqual(monthly(s), [{ month: "2026-01", income: 2500, expense: 860 }]);
});

test("sugestão de limite: média dos meses completos, arredondada, sem meses antes do primeiro dado", async () => {
  const { suggestFromBase, monthlyBase, roundLimit } = await import("./budgetSuggest.ts");
  assert.deepEqual([0, 7, 100, 101, 230].map(roundLimit), [0, 10, 100, 150, 250]);
  assert.equal(suggestFromBase([]), null);
  assert.equal(suggestFromBase([{ month: "2026-01", total: 0 }]), null);
  assert.equal(suggestFromBase([{ month: "2026-01", total: 300 }, { month: "2026-02", total: 400 }, { month: "2026-03", total: 410 }]).value, 400);

  const buy = (date, amount) => tx("card", "DEBIT", amount, "Shopping", { date: `${date}T12:00:00.000Z` });
  const s = {
    accounts: [{ id: "card", type: "CREDIT" }],
    transactions: [buy("2026-02-10", 100), buy("2026-03-10", 200), buy("2026-04-10", 999)],
  };
  // Em abril: base = fev e mar (jan é anterior ao primeiro dado); abril, o mês aberto, fica de fora.
  const base = monthlyBase(s, "category:compras", "2026-04");
  assert.deepEqual(base, [{ month: "2026-02", total: 100 }, { month: "2026-03", total: 200 }]);
  assert.equal(suggestFromBase(base).value, 150);
  assert.deepEqual(monthlyBase(s, "invalido", "2026-04"), []);
});

test("fatura: compras sem dono ganham a linha 'dono a definir' e as linhas somam o total", async () => {
  const { byOwnerOpen, byOwner } = await import("./analytics.ts");
  const mk = (id, amount, extra = {}) => ({ id, accountId: "c", type: "DEBIT", amount, date: "2026-12-01T12:00:00.000Z", description: id, creditCardMetadata: { cardNumber: "1111" }, ...extra });
  const cards = { "2222": { owner: "Ana" } };
  const txs = [mk("a", 100), mk("b", 50, { creditCardMetadata: { cardNumber: "2222" } }), mk("c", 30, { ownerOpen: true }), mk("d", -20, { type: "CREDIT" })];
  const rows = byOwnerOpen(txs, cards);
  assert.deepEqual(rows.map((r) => [r.owner, r.total]), [["Eu", 80], ["Ana", 50], ["dono a definir", 30]]);
  assert.equal(rows.reduce((x, r) => x + r.total, 0), txs.reduce((x, t) => x + t.amount, 0));
  // Sem compra em aberto: igual ao byOwner.
  assert.deepEqual(byOwnerOpen(txs.filter((t) => !t.ownerOpen), cards), byOwner(txs.filter((t) => !t.ownerOpen), cards));
});

test("entrada 'pagamento recebido' em conta corrente sem saída conta como entrada; fatura de cartão e entrada com par continuam internas", async () => {
  const { markTransfers } = await import("./transfers.ts");
  const { monthly, isIncome, cardIds } = await import("./analytics.ts");
  const { classify, isInternal } = await import("./categories.ts");
  const mk = () => {
    const credit = (day, amount, extra = {}) => tx("nu", "CREDIT", amount, "Same person transfer", { description: "Pagamento recebido", date: `2026-12-${day}T12:00:00.000Z`, ...extra });
    return {
      accounts: [{ id: "nu", type: "BANK" }, { id: "mp", type: "BANK" }, { id: "card", type: "CREDIT" }],
      transactions: [
        tx("nu", "CREDIT", 2000, "Salary", { date: "2026-12-05T12:00:00.000Z" }),
        tx("card", "CREDIT", -972.93, "Credit card payment", { description: "Pagamento recebido", date: "2026-12-14T12:00:00.000Z" }), // fatura paga em parte por Pix de outra pessoa: nunca é entrada, mesmo sem saída
        credit("11", 233),                                                    // idem
        credit("11", 370, { id: "pair" }),                                    // tem saída em outra conta: interno
        tx("mp", "DEBIT", -370, "Transfer - PIX", { date: "2026-12-10T12:00:00.000Z" }),
        credit("18", 50, { description: "Transferência recebida Maria", id: "ext" }),
        tx("card", "CREDIT", -500, "Credit card payment", { description: "Pagamento recebido", date: "2026-12-12T12:00:00.000Z" }), // fatura: continua interna
        tx("nu", "CREDIT", 80, "Fixed income", { description: "Resgate", date: "2026-12-13T12:00:00.000Z" }),               // resgate: continua interno
        tx("mp", "CREDIT", 450, "Same person transfer", { description: "Dinheiro reservado Cofrinho da virada", date: "2026-12-01T12:00:00.000Z" }), // cofrinho: nunca é entrada, mesmo sem par
        tx("mp", "CREDIT", 70, "Same person transfer", { description: "Dinheiro retirado", date: "2026-12-02T12:00:00.000Z" }),
        tx("mp", "CREDIT", 60, "Same person transfer", { id: "same", description: "Pagamento recebido", date: "2026-12-03T12:00:00.000Z" }), // par na mesma instituição
        tx("mp", "DEBIT", -60, "Transfer - PIX", { date: "2026-12-03T12:00:00.000Z" }),
      ],
    };
  };
  const s = mk();
  markTransfers(s);
  assert.deepEqual(monthly(s), [{ month: "2026-12", income: 2000 + 233 + 50, expense: 0 }]);
  const [, , a, pair] = s.transactions;
  assert.equal(isInternal(a), false);
  assert.match(a.unpairedWhy, /sem saída|não há saída/);
  assert.equal(classify(a, {}).group, "renda");
  assert.equal(isIncome(a, cardIds(s)), true);
  assert.equal(isInternal(pair), true);
  assert.equal(pair.unpairedWhy, undefined);

  // Lista do usuário: "match" força interno, "external" força entrada mesmo com par.
  const t = mk();
  markTransfers(t, { match: ["recebid"], external: [] });
  assert.equal(t.transactions.filter((x) => x.unpairedWhy).length, 0);
  const u = mk();
  markTransfers(u, { match: [], external: ["pagamento recebido"] });
  assert.ok(u.transactions.find((x) => x.id === "pair").unpairedWhy);

  // Fora da janela não é par; a outra conta conectada depois (saída aparece) torna a entrada interna, sem duplicar.
  const w = mk();
  w.transactions.find((x) => x.id === "pair").date = "2026-12-20T12:00:00.000Z";
  markTransfers(w);
  assert.ok(w.transactions.find((x) => x.id === "pair").unpairedWhy);
  const later = mk();
  later.accounts.push({ id: "pj", type: "BANK" });
  later.transactions.push(tx("pj", "DEBIT", -233, "Transfer - PIX", { date: "2026-12-11T12:00:00.000Z" }));
  markTransfers(later);
  assert.deepEqual(monthly(later), [{ month: "2026-12", income: 2050, expense: 0 }]);
});

test("crédito em conta de cartão que o usuário marcou como Renda vira entrada e deixa de abater despesas; sem escolha, segue como fatura/estorno", async () => {
  const { monthly } = await import("./analytics.ts");
  const { pick } = await import("./categories.ts");
  const mk = (extra) => ({
    accounts: [{ id: "card", type: "CREDIT" }],
    transactions: [
      tx("card", "DEBIT", 500, "Shopping"),
      tx("card", "CREDIT", -233, "Credit card payment", { description: "Pagamento de fatura", operationType: "PAGAMENTO_FATURA", ...extra }),
      tx("card", "CREDIT", -60, "Shopping", { description: "Estorno loja" }),
    ],
  });
  assert.deepEqual(monthly(mk({})), [{ month: "2026-01", income: 0, expense: 440 }]);
  assert.deepEqual(monthly(mk({ bankCategory: "Credit card payment", category: pick("renda") })), [{ month: "2026-01", income: 233, expense: 440 }]);
  // Aprendido (não escolhido) não conta como renda: segue como estorno de cartão, como antes.
  assert.deepEqual(monthly(mk({ bankCategory: "Credit card payment", category: pick("renda"), learned: true })), [{ month: "2026-01", income: 0, expense: 207 }]);
});

test("desconto de antecipação acompanha o dono da compra parcelada (e não abate os seus gastos)", async () => {
  const { assignOwners } = await import("./owners.ts");
  const { isRefund, ownerOf } = await import("./analytics.ts");
  const part = (id, n, date) => tx("c", "DEBIT", 139, "Shopping", { id, date: date + "T12:00:00.000Z", description: "Loja X", creditCardMetadata: { cardNumber: "6092", payeeMCC: 1, installmentNumber: n, totalInstallments: 10 } });
  const all = [part("1", 1, "2026-12-19"), part("2", 2, "2026-12-20"), part("3", 3, "2026-12-20"),
    tx("c", "CREDIT", -51.06, "Other", { id: "d", date: "2026-12-20T12:00:00.000Z", description: "Desconto Antecipação" }),
    tx("c", "DEBIT", 20, "Other", { id: "o", date: "2026-12-20T12:00:00.000Z", description: "Outra loja", creditCardMetadata: { cardNumber: "6092", payeeMCC: 1 } })];
  const s = { accounts: [{ id: "c", type: "CREDIT", number: "1111" }], transactions: all };
  assignOwners(s, { overrides: { 2: "Amigo" }, rules: [] }, {});
  assert.ok(isRefund(all[3], new Set(["c"])));
  assert.deepEqual(all.map((t) => ownerOf(t, {})), ["Amigo", "Amigo", "Amigo", "Amigo", "Eu"]);
});

test("Pix de mesmo valor com outras pessoas não vira transferência entre contas próprias", async () => {
  const { markTransfers } = await import("./transfers.ts");
  const who = (payer, receiver) => ({ paymentData: { payer: { documentNumber: { value: payer } }, receiver: { documentNumber: { value: receiver } } } });
  const run = (sent, got, to = "mp") => {
    const s = {
      accounts: [{ id: "nu", type: "BANK" }, { id: "mp", type: "BANK" }, { id: "card", type: "CREDIT" }],
      transactions: [
        tx("nu", "DEBIT", -50, "Transfer - PIX", { date: "2026-12-05T12:00:00.000Z", ...sent }),
        tx(to, "CREDIT", to === "card" ? -50 : 50, "Transfer - PIX", { date: "2026-12-06T12:00:00.000Z", ...got }),
        // De onde sai o CPF do usuário: ele paga uma compra.
        tx("nu", "DEBIT", -10, "Transfer - PIX", { date: "2026-12-01T12:00:00.000Z", ...who("111.222.333-44", "999.999.999-99") }),
      ],
    };
    markTransfers(s);
    const [m] = monthly(s);
    return [m.income, m.expense - 10];
  };
  const me = "111.222.333-44", ana = "555.666.777-88", ze = "222.333.444-55";
  assert.deepEqual(run(who(me, ana), who(ze, me)), [50, 50]);
  assert.deepEqual(run(who(me, ana), {}), [50, 50]); // basta uma das pontas mostrar outra pessoa
  assert.deepEqual(run({}, who(ze, me)), [50, 50]);
  assert.deepEqual(run({}, {}), [0, 0]); // sem documento vale o par de valor
  assert.deepEqual(run(who(me, me), {}), [0, 0]); // saída para si mesmo, e a outra conta não mandou documento
  assert.deepEqual(run(who(me, "***.222.333-**"), who("***.222.333-**", me)), [0, 0]); // documento mascarado é o mesmo
  assert.deepEqual(run(who(me, "18.236.120/0001-58"), {}, "card"), [0, 0]); // fatura paga por Pix: quem recebe é o banco
});

test("horário dos dados dos bancos sai no fuso do usuário, não no do servidor", async () => {
  const { bankDates } = await import("./analytics.ts");
  const s = { items: [{ id: "i", lastUpdatedAt: "2026-12-24T01:06:00Z", connector: { name: "Banco Sol" } }], accounts: [{ id: "a", itemId: "i", type: "BANK", name: "Conta" }] };
  assert.equal(bankDates(s), "Banco Sol até 23/12, 22:06");
});
