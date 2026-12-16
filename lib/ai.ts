import "server-only";
import { kvGet, kvPut } from "./kv";
import { withTenant } from "./tenant";

/** AI_PROVIDER manda (off desliga a IA; groq usa a nuvem da Groq, só com resumos); sem ele, usa a Anthropic se houver chave e o Ollama se não houver. */
export function aiProvider(): "ollama" | "anthropic" | "groq" | "off" {
  const p = process.env.AI_PROVIDER?.trim();
  if (p === "ollama" || p === "anthropic" || p === "groq" || p === "off") return p;
  return process.env.ANTHROPIC_API_KEY ? "anthropic" : "ollama";
}
export const ollamaUrl = () => process.env.OLLAMA_URL || "http://localhost:11434";
export const ollamaModel = () => process.env.OLLAMA_MODEL || "qwen3:4b";

/** Pergunta única ao modelo local, sem streaming. */
export async function askOllama(system: string, user: string): Promise<string> {
  const r = await fetch(`${ollamaUrl()}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal: AbortSignal.timeout(180_000),
    body: JSON.stringify({
      model: ollamaModel(),
      stream: false,
      think: true,
      messages: [{ role: "system", content: system }, { role: "user", content: user }],
      options: { num_ctx: 8192, temperature: 0.3 },
    }),
  });
  if (!r.ok) throw new Error(`Erro do Ollama (${r.status}): ${await r.text()}`);
  return ((await r.json()) as { message?: { content?: string } }).message?.content ?? "";
}

// Modelo em uso: o escolhido automaticamente (cache em memória) ou GROQ_MODEL como preferência inicial.
let picked: string | undefined;
export const groqModel = () => picked || process.env.GROQ_MODEL || "openai/gpt-oss-120b";
const PREFER = ["openai/gpt-oss-120b", "llama-3.3-70b-versatile", "openai/gpt-oss-20b", "meta-llama/llama-4-scout-17b-16e-instruct", "llama-3.1-8b-instant"];

/** Pergunta à Groq quais modelos a chave enxerga e escolhe o melhor com suporte a ferramentas. */
async function pickModel(key: string): Promise<boolean> {
  const r = await fetch(process.env.GROQ_MODELS_URL || "https://api.groq.com/openai/v1/models", { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(15_000) });
  if (!r.ok) return false;
  const ids = ((await r.json()) as { data?: { id: string; active?: boolean }[] }).data?.filter((m) => m.active !== false).map((m) => m.id) ?? [];
  const next = PREFER.find((m) => ids.includes(m) && m !== picked) ?? ids.find((m) => /llama|gpt-oss/.test(m) && !/guard|whisper|tts|prompt/.test(m) && m !== picked);
  if (!next) return false;
  picked = next;
  await usageTenant(() => kvPut("groq-model.json", JSON.stringify(next))).catch(() => {});
  return true;
}

type Bucket = { req: number; tok: number };
export type GroqLog = { model: string; days: Record<string, Bucket>; hours: Record<string, Bucket> };
const brTime = () => new Date().toLocaleString("sv-SE", { timeZone: "America/Sao_Paulo", hour12: false }); // AAAA-MM-DD HH:MM:SS

/** Conta cada pedido à Groq por hora e por dia (a chave é uma só, então o painel vale para todos). */
async function recordUse(model: string, tokens: number) {
  const t = brTime();
  const day = t.slice(0, 10), hour = t.slice(0, 13);
  await usageTenant(async () => {
    const log: GroqLog = JSON.parse((await kvGet("groq-log.json")) ?? "null") ?? { model, days: {}, hours: {} };
    log.model = model;
    for (const [m, k] of [[log.days, day], [log.hours, hour]] as const) (m[k] ??= { req: 0, tok: 0 }, m[k].req++, m[k].tok += tokens);
    for (const k of Object.keys(log.days).sort().slice(0, -30)) delete log.days[k];
    for (const k of Object.keys(log.hours).sort().slice(0, -72)) delete log.hours[k];
    await kvPut("groq-log.json", JSON.stringify(log));
  }).catch(() => {});
}
export const readGroqLog = async (): Promise<GroqLog | null> =>
  usageTenant(async () => JSON.parse((await kvGet("groq-log.json")) ?? "null")).catch(() => null);

export type Turn = { role: "system" | "user" | "assistant" | "tool"; content: string | null; tool_calls?: unknown; tool_call_id?: string };

/** Chamada à Groq (API compatível com a da OpenAI). Devolve a Response crua; quem chama trata o erro e o stream. */
export async function groqFetch(messages: Turn[], stream: boolean, signal?: AbortSignal, tools?: readonly unknown[]): Promise<Response> {
  const key = process.env.GROQ_API_KEY;
  if (!key) throw new Error("Configure GROQ_API_KEY para usar a IA na nuvem.");
  picked ??= await usageTenant(async () => JSON.parse((await kvGet("groq-model.json")) ?? "null") as string | null).catch(() => null) ?? undefined;
  const call = () =>
    fetch(process.env.GROQ_URL || "https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      signal: signal ?? AbortSignal.timeout(60_000),
      body: JSON.stringify({ model: groqModel(), messages, stream, temperature: 0.3, max_tokens: 900, ...(groqModel().includes("gpt-oss") && { reasoning_effort: "low" }), ...(tools && { tools, tool_choice: "auto" }) }),
    });
  let r = await call();
  // Modelo inexistente ou sem acesso: escolhe outro da lista da chave e tenta de novo (até 3 vezes).
  for (let i = 0; i < 3 && (r.status === 404 || r.status === 400); i++) {
    if (!(await r.clone().text()).includes("model")) break;
    if (!(await pickModel(key))) break;
    r = await call();
  }
  await saveUsage(r.headers);
  let tokens = 0;
  if (r.ok && !stream) tokens = ((await r.clone().json().catch(() => null)) as { usage?: { total_tokens?: number } } | null)?.usage?.total_tokens ?? 0;
  await recordUse(groqModel(), tokens);
  return r;
}

/** O limite é da chave, não de cada pessoa: guarda no tenant de sistema o que a Groq informou no último pedido. */
export type GroqUsage = { requestsLimit: number; requestsLeft: number; tokensLimit: number; tokensLeft: number; resetRequests: string; at: string };
const usageTenant = <T>(fn: () => Promise<T>) => withTenant("_system", fn);

async function saveUsage(h: Headers) {
  const n = (k: string) => Number(h.get(k));
  if (!h.get("x-ratelimit-limit-requests")) return;
  const u: GroqUsage = { requestsLimit: n("x-ratelimit-limit-requests"), requestsLeft: n("x-ratelimit-remaining-requests"), tokensLimit: n("x-ratelimit-limit-tokens"), tokensLeft: n("x-ratelimit-remaining-tokens"), resetRequests: h.get("x-ratelimit-reset-requests") ?? "", at: new Date().toISOString() };
  await usageTenant(() => kvPut("groq-usage.json", JSON.stringify(u))).catch(() => {});
}

export const readGroqUsage = async (): Promise<GroqUsage | null> =>
  usageTenant(async () => JSON.parse((await kvGet("groq-usage.json")) ?? "null")).catch(() => null);

export const groqError = async (r: Response) =>
  r.status === 401 ? "A chave da Groq foi recusada (GROQ_API_KEY)."
  : r.status === 429 ? "Limite gratuito da Groq atingido (tokens por minuto ou pedidos do dia). Espere um pouco e tente de novo."
  : r.status === 404 || r.status === 400 ? `A Groq não aceitou o modelo ${groqModel()}. Nenhum modelo alternativo funcionou. ${(await r.text()).slice(0, 200)}`
  : `Erro da Groq (${r.status}).`;

/** Pergunta única, sem streaming, ao provedor ativo (Groq na nuvem, Ollama local). */
export async function askAI(system: string, user: string): Promise<string> {
  if (aiProvider() !== "groq") return askOllama(system, user);
  const r = await groqFetch([{ role: "system", content: system }, { role: "user", content: user }], false);
  if (!r.ok) throw new Error(await groqError(r));
  return ((await r.json()) as { choices?: { message?: { content?: string } }[] }).choices?.[0]?.message?.content ?? "";
}

/** Tudo que o painel de uso mostra, num só lugar: limites lidos da Groq (cabeçalhos dos pedidos) e a nossa contagem por hora e por dia. */
export async function groqPanel() {
  const [log, usage] = await Promise.all([readGroqLog(), readGroqUsage()]);
  const now = brTime(), today = now.slice(0, 10);
  const days = Array.from({ length: 14 }, (_, i) => {
    const d = new Date(Date.parse(`${today}T12:00:00Z`) - (13 - i) * 864e5).toISOString().slice(0, 10);
    return { label: `${d.slice(8)}/${d.slice(5, 7)}`, ...(log?.days[d] ?? { req: 0, tok: 0 }) };
  });
  const hours = Array.from({ length: 24 }, (_, h) => {
    const hh = String(h).padStart(2, "0");
    return { label: `${hh}h`, ...(log?.hours[`${today} ${hh}`] ?? { req: 0, tok: 0 }) };
  });
  return { model: log?.model ?? groqModel(), usage, days, hours, today: days[13] };
}
export type GroqPanel = Awaited<ReturnType<typeof groqPanel>>;
