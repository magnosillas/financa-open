// node --test lib/today.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({ resolve: (id, ctx, next) => next(/^\.\/\w+$/.test(id) ? `${id}.ts` : id, ctx) });
const { today, brl } = await import("./analytics.ts");

test("today() dá o dia no fuso configurado, igual ao toLocaleDateString", () => {
  for (const tz of ["America/Sao_Paulo", "UTC", "Asia/Tokyo"]) {
    process.env.APP_TZ = tz;
    assert.equal(today(), new Date().toLocaleDateString("sv-SE", { timeZone: tz }));
  }
  delete process.env.APP_TZ;
  assert.match(today(), /^\d{4}-\d{2}-\d{2}$/);
});

test("today() é rápido o bastante para ser chamado por transação", () => {
  const t0 = performance.now();
  for (let i = 0; i < 20000; i++) today();
  assert.ok(performance.now() - t0 < 1000, "20 mil chamadas devem levar bem menos de 1 s");
});

test("brl formata em reais", () => {
  assert.equal(brl(1234.5).replace(/\s/g, " "), "R$ 1.234,50");
});
