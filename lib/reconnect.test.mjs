// node --test lib/reconnect.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({ resolve: (id, ctx, next) => next(/^\.\/\w+$/.test(id) ? `${id}.ts` : id, ctx) });
const { EMPTY, moveMarks, movedTransactions, reconnect } = await import("./reconnect.ts");
const { keepHistory } = await import("./merge.ts");

const FROM = "2025-12-20";
const acc = (id, number = "12345-6", extra = {}) => ({ id, type: "BANK", subtype: "CHECKING_ACCOUNT", number, name: "Conta Sol", ...extra });
const t = (id, accountId, date, description = `Loja ${date}`, amount = -10) => ({ id, accountId, date: `${date}T12:00:00.000Z`, type: "DEBIT", amount, description });
const snap = (accounts, transactions, extra = {}) => ({ accounts, transactions, bills: {}, items: [], investments: [], loans: [], categories: [], errors: [], ...extra });
const DAYS = ["2026-07-01", "2026-08-02", "2026-09-03", "2026-10-04", "2026-11-05", "2026-12-06"];
const old = () => snap([acc("a1"), acc("b", "999", { name: "Conta Lua" })], [t("velha", "a1", "2025-01-10"), ...DAYS.map((d, i) => t(`o${i}`, "a1", d)), t("lua", "b", "2026-12-01")], { bills: { a1: [{ id: "f", dueDate: "2025-02-01" }] } });
const again = (id = "a2", days = DAYS, number) => snap([acc(id, number), acc("b", "999", { name: "Conta Lua" })], [...days.map((d) => t(`${id}-${d}`, id, d)), t("lua", "b", "2026-12-01")]);
const ids = (s) => s.transactions.map((x) => x.id).sort();

test("conta reconectada com outro id mantém o histórico, as faturas e as marcações", () => {
  const fresh = again();
  const r = reconnect(old(), EMPTY, fresh);
  assert.deepEqual([...r.moved], [["a1", "a2"]]);
  assert.equal(r.archive.accounts.length, 0);
  const moved = movedTransactions(r.past, fresh);
  assert.equal(moved.get("o0"), "a2-2026-07-01");
  assert.equal(moved.size, 6);
  assert.deepEqual(moveMarks({ o0: "pets", outra: "lazer" }, moved), { o0: "pets", outra: "lazer", "a2-2026-07-01": "pets" });
  assert.equal(moveMarks({ outra: "lazer" }, moved), null);
  const out = keepHistory(r.past, fresh, FROM, r.back);
  assert.ok(ids(out).includes("velha"));
  assert.equal(out.transactions.length, 8); // 6 novas, a velha e a do outro banco: nada repetido
  assert.equal(out.transactions.find((x) => x.id === "velha").accountId, "a2");
});

test("conta que sai fica guardada e volta depois, com o mesmo id ou com outro", () => {
  const without = snap([acc("b", "999", { name: "Conta Lua" })], [t("lua", "b", "2026-12-01")]);
  const gone = reconnect(old(), EMPTY, without);
  assert.deepEqual(gone.archive.accounts.map((a) => a.id), ["a1"]);
  assert.equal(gone.archive.transactions.length, 7);
  const between = keepHistory(gone.past, without, FROM, gone.back);
  assert.deepEqual(ids(between), ["lua"]); // fora das telas enquanto não volta
  for (const id of ["a1", "a3"]) {
    const fresh = again(id);
    const r = reconnect(between, gone.archive, fresh);
    assert.equal(r.archive.accounts.length, 0);
    assert.equal(r.safe.accounts.length, 1); // continua guardada até os dados novos serem gravados
    const out = keepHistory(r.past, fresh, FROM, r.back);
    assert.ok(ids(out).includes("velha"));
    assert.equal(out.transactions.length, 8);
    assert.equal(out.bills[id].length, 1);
  }
});

test("banco que volta com menos meses, ou ainda sem nada, não apaga o que o app já tinha", () => {
  const short = again("a2", DAYS.slice(3));
  const r = reconnect(old(), EMPTY, short);
  const one = keepHistory(r.past, short, FROM, r.back);
  assert.deepEqual(one.since, { a2: "2026-10-04" });
  assert.equal(one.transactions.length, 8);
  const two = keepHistory(one, short, FROM); // na sincronização seguinte também
  assert.deepEqual(ids(two), ids(one));
  const full = keepHistory(two, again("a2"), FROM); // o banco completou o histórico: não duplica
  assert.equal(full.transactions.length, 8);

  const none = again("a2", []);
  const e = reconnect(old(), EMPTY, none);
  const kept = keepHistory(e.past, none, FROM, e.back);
  assert.equal(kept.transactions.length, 8);
  const later = again("a2");
  assert.equal(movedTransactions(kept, later).size, 6); // as marcações passam quando os lançamentos chegam
  assert.equal(keepHistory(kept, later, FROM).transactions.length, 8);
});

test("datas direto da Pluggy vêm como Date", () => {
  const raw = again("a2", DAYS.slice(3));
  const fresh = { ...raw, transactions: raw.transactions.map((x) => ({ ...x, date: new Date(x.date) })) };
  const r = reconnect(old(), EMPTY, fresh);
  const out = keepHistory(r.past, fresh, FROM, r.back);
  assert.deepEqual(out.since, { a2: "2026-10-04" });
  assert.equal(out.transactions.length, 8);
  assert.equal(movedTransactions(r.past, fresh).size, 3);
});

test("conta diferente não herda histórico", () => {
  const news = (a, txs) => snap([a, acc("b", "999", { name: "Conta Lua" })], txs);
  const other = (a, txs = []) => reconnect(old(), EMPTY, news(a, txs)).moved.size;
  assert.equal(other(acc("x", "777")), 0); // outro número
  assert.equal(other(acc("x", "12345-6", { name: "Conta Mar" })), 0); // outro banco
  assert.equal(other(acc("x", "")), 0);
  assert.equal(other(acc("x"), DAYS.map((d, i) => t(`x${i}`, "x", d, "Nada a ver", -99))), 0); // mesmo período, nenhum lançamento igual
  // Duas candidatas: na dúvida, não junta e guarda.
  const twin = reconnect(old(), EMPTY, snap([acc("x"), acc("y"), acc("b", "999", { name: "Conta Lua" })], []));
  assert.equal(twin.moved.size, 0);
  assert.equal(twin.archive.accounts.length, 1);
});

test("dois lançamentos iguais no mesmo dia casam um com um", () => {
  const a = snap([acc("a")], [t("1", "a", "2026-12-01", "Café"), t("2", "a", "2026-12-01", "Café")]);
  const b = snap([acc("a")], [t("3", "a", "2026-12-01", "Café"), t("4", "a", "2026-12-01", "Café")]);
  assert.deepEqual([...movedTransactions(a, b)], [["1", "3"], ["2", "4"]]);
});
