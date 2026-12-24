import "server-only";
import { createHash } from "node:crypto";
import { hasDb, kvGet, kvPrefetch, kvPut, kvSeen, kvVersions } from "./kv";

/** Um deploy pode mudar a conta: o resultado guardado por outra versão do código não vale. */
const BUILD = process.env.VERCEL_GIT_COMMIT_SHA ?? "";

/**
 * Conta pronta guardada numa chave pequena, para não baixar o snapshot só para refazê-la. Vale enquanto nenhuma das chaves de
 * `inputs` mudar no banco (compara as versões das linhas, não um prazo) e `salt` for o mesmo (dia, visão escolhida etc.).
 * `compute` tem de ler todas as `inputs` por lib/kv.ts. Sem Postgres (PC) calcula sempre.
 */
export async function derived<T>(name: string, inputs: string[], salt: string, compute: () => Promise<T | null>): Promise<T | null> {
  if (!hasDb) return compute();
  await kvPrefetch([name], inputs);
  const sign = (versions: string) => createHash("sha256").update([BUILD, salt, versions].join("\n")).digest("base64url");
  const sig = sign(await kvVersions(inputs));
  try {
    const saved = JSON.parse((await kvGet(name)) ?? "null") as { sig: string; value: T } | null;
    if (saved?.sig === sig) return saved.value;
  } catch { /* ilegível: refaz */ }
  const value = await compute();
  // Se alguém gravou durante a conta, o que foi lido não é o que a assinatura diz: devolve, mas não guarda.
  const seen = await kvSeen(inputs);
  if (value !== null && seen !== null && sign(seen) === sig) await kvPut(name, JSON.stringify({ sig, value })).catch(() => {});
  return value;
}
