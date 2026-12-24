// node --test lib/keywrap.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({ resolve: (id, ctx, next) => next(/^\.\/\w+$/.test(id) ? `${id}.ts` : id, ctx) });
const k = await import("./keywrap.ts");

test("senha abre, errada não; recuperação abre; troca de senha mantém a chave", async () => {
  const { vault, dk, recovery } = await k.newVault("uma senha bem longa");
  assert.ok(dk.equals(await k.unlockVault(vault, "uma senha bem longa", "password")));
  assert.equal(await k.unlockVault(vault, "outra senha qualquer", "password"), null);
  assert.ok(dk.equals(await k.unlockVault(vault, recovery.toLowerCase().replaceAll("-", " "), "recovery")));
  assert.ok(k.checkKey(vault, dk));
  assert.ok(!k.checkKey(vault, Buffer.alloc(32)));
  const novo = await k.rewrapPassword(vault, dk, "senha nova bem longa");
  assert.equal(await k.unlockVault(novo, "uma senha bem longa", "password"), null);
  assert.ok(dk.equals(await k.unlockVault(novo, "senha nova bem longa", "password")));
  assert.ok(dk.equals(await k.unlockVault(novo, recovery, "recovery")));
  const outro = await k.rewrapRecovery(novo, dk);
  assert.notEqual(outro.recovery, recovery);
  assert.equal(await k.unlockVault(outro.vault, recovery, "recovery"), null);
  assert.ok(dk.equals(await k.unlockVault(outro.vault, outro.recovery, "recovery")));
  assert.ok(dk.equals(await k.unlockVault(outro.vault, "senha nova bem longa", "password")));
});

test("senha curta é recusada; selar e abrir devolve o texto; chave errada falha", async () => {
  await assert.rejects(k.newVault("curta"), /pelo menos 12/);
  const key = Buffer.alloc(32, 7);
  assert.equal(k.openWith(key, k.sealWith(key, "olá")).toString(), "olá");
  assert.throws(() => k.openWith(Buffer.alloc(32, 8), k.sealWith(key, "x")));
  assert.match(k.newRecoveryCode(), /^([A-Z2-7]{4}-){7}[A-Z2-7]{4}$/);
});
