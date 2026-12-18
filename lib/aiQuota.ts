import "server-only";
import { kvGet, kvPut } from "./kv";
import { tenant, withTenant } from "./tenant";

/**
 * Perguntas por pessoa por dia no assistente da nuvem. A chave da Groq é uma só e tem cota gratuita
 * (~100 pedidos/dia), então sem isto uma pessoa esgota a de todo mundo. AI_USER_DAILY_LIMIT: padrão 30; 0 = sem limite.
 * Fica no espaço do sistema (chave do servidor) para funcionar mesmo com os dados da pessoa travados.
 */
const KEY = "ai-quota.json";
type Log = { day: string; used: Record<string, number> };

export const userDailyLimit = () => {
  const n = Number(process.env.AI_USER_DAILY_LIMIT);
  return process.env.AI_USER_DAILY_LIMIT !== undefined && process.env.AI_USER_DAILY_LIMIT !== "" && Number.isFinite(n) && n >= 0 ? Math.floor(n) : 30;
};
const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });

/** Conta uma pergunta. Devolve ok=false quando a pessoa já usou o limite do dia. Se não conseguir gravar, deixa passar (a Groq ainda limita). */
export async function takeAiQuota(): Promise<{ ok: boolean; limit: number; left: number }> {
  const limit = userDailyLimit();
  if (limit === 0) return { ok: true, limit, left: Infinity };
  const who = await tenant();
  try {
    return await withTenant("_system", async () => {
      const log: Log = JSON.parse((await kvGet(KEY)) ?? "null") ?? { day: "", used: {} };
      if (log.day !== today()) { log.day = today(); log.used = {}; }
      const used = log.used[who] ?? 0;
      if (used >= limit) return { ok: false, limit, left: 0 };
      log.used[who] = used + 1;
      await kvPut(KEY, JSON.stringify(log));
      return { ok: true, limit, left: limit - used - 1 };
    });
  } catch {
    return { ok: true, limit, left: limit };
  }
}
