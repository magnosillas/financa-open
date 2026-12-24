// node --test lib/backup.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { registerHooks } from "node:module";

registerHooks({ resolve: (id, ctx, next) => next(/^\.\/\w+$/.test(id) ? `${id}.ts` : id, ctx) });
const { openLocked, parseBackup, unzipBackup } = await import("./backup.ts");
const { newVault, sealWith } = await import("./keywrap.ts");
const { pack } = await import("./pack.ts");

const CHAT = "chats/11111111-2222-4333-8444-555555555555.json";
const data = () => ({
  "snapshot.json": {
    syncedAt: "2026-12-01T10:00:00.000Z", items: [], accounts: [{ id: "a", type: "BANK", balance: 10 }],
    transactions: [{ id: "t", accountId: "a", date: "2026-12-01T12:00:00.000Z", amount: -5, description: null }],
    bills: { a: [{ id: "b", dueDate: "2026-12-10", totalAmount: 5, payments: [], financeCharges: [] }] }, investments: [], loans: [], categories: [], errors: [],
  },
  "rules.json": { overrides: { t: "pets" }, rules: [{ id: "1", match: "loja", category: "pets" }] },
  "cards.json": { 1234: "Azul", 5678: { name: "Verde" } },
  "goals.json": [{ id: "g", name: "Viagem", target: 100, saved: 0 }],
  [CHAT]: { id: CHAT.slice(6, -5), title: "Oi", createdAt: "2026-12-01", updatedAt: "2026-12-01", month: "2026-12", messages: [{ role: "user", content: "Oi" }] },
});
const file = (d, extra) => JSON.stringify({ exportedAt: "2026-12-02T00:00:00.000Z", account: "ana@example.com", data: d, ...extra });

test("cópia boa volta inteira", () => {
  assert.deepEqual(parseBackup(file(data())).data, data());
  assert.equal(unzipBackup(gzipSync(file(data()))), file(data()));
});

test("só entra o que é da pessoa: nada de cofre, credencial, cota, aparelho ou chave desconhecida", () => {
  const bad = { "vault.json": {}, "pluggy.enc": "x", "widget.enc": "x", "ai-quota.json": {}, "push-subs.json": [], "users.json": [], "sync.json": {}, "shell-cache.json": {}, "restore-undo.json": {}, "chats/../vault.json": {}, constructor: {} };
  const raw = file({ ...data(), ...bad }).replace('"data":{', '"data":{"__proto__":{},');
  assert.deepEqual(Object.keys(parseBackup(raw).data).sort(), Object.keys(data()).sort());
  assert.throws(() => parseBackup(file(bad)), /não é uma cópia/);
});

test("arquivo errado ou parte estragada: não restaura nada", () => {
  for (const raw of ["", "{", "[]", "null", "{}", file(data(), { exportedAt: "ontem" }), file([])]) assert.throws(() => parseBackup(raw), /não é uma cópia/);
  const breaks = [
    (d) => delete d["snapshot.json"].accounts,
    (d) => (d["snapshot.json"].transactions[0].amount = "5"),
    (d) => (d["snapshot.json"].transactions[0].date = "x"),
    (d) => (d["snapshot.json"].bills = []),
    (d) => (d["rules.json"] = []),
    (d) => delete d["snapshot.json"].bills.a[0].payments,
    (d) => delete d["snapshot.json"].loans,
    (d) => (d["goals.json"][0].target = null),
    (d) => (d[CHAT].messages = "oi"),
  ];
  for (const f of breaks) {
    const d = data();
    f(d);
    assert.throws(() => parseBackup(file(d)), /incompleta/);
  }
  assert.throws(() => unzipBackup(Buffer.from("oi")), /Não consegui abrir/);
});

test("cópia trancada abre com a senha ou o código, e só com eles", async () => {
  const { vault, dk, recovery } = await newVault("uma senha bem longa");
  const rows = Object.fromEntries(Object.entries({ ...data(), "push-subs.json": [1] }).map(([k, v]) => [k, sealWith(dk, pack(JSON.stringify(v)))]));
  const copy = { exportedAt: "2026-12-02T00:00:00.000Z", vault, rows };
  for (const secret of ["uma senha bem longa", recovery]) assert.deepEqual(parseBackup(await openLocked(copy, secret)).data, data());
  await assert.rejects(openLocked(copy, "outra senha"), /Senha ou código errado/);
  await assert.rejects(openLocked({ ...copy, rows: { ...rows, "rules.json": rows["rules.json"].slice(0, -8) } }, recovery), /incompleta/);
  await assert.rejects(openLocked({ rows }, recovery), /não é uma cópia/);
});
