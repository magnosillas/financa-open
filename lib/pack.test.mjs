// node --test lib/pack.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { pack, packed, unpack } from "./pack.ts";
import { openWith, sealWith } from "./keywrap.ts";

const big = JSON.stringify(Array.from({ length: 500 }, (_, i) => ({ id: i, nome: "Padaria São João", valor: i / 7 })));

test("o que foi gravado sem compactar (formato antigo) continua abrindo", () => {
  const key = randomBytes(32);
  for (const text of [big, "{}", "", "null"]) assert.equal(unpack(openWith(key, sealWith(key, text))), text);
});

test("compacta, criptografa e volta idêntico, com acentos", () => {
  const key = randomBytes(32);
  const sealed = sealWith(key, pack(big));
  assert.ok(packed(openWith(key, sealed)));
  assert.equal(unpack(openWith(key, sealed)), big);
  assert.ok(sealed.length < sealWith(key, big).length / 3);
});

test("texto pequeno não é compactado", () => {
  assert.ok(!packed(pack("{\"a\":1}")));
  assert.equal(unpack(pack("ação")), "ação");
});
