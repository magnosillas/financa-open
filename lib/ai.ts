import "server-only";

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

export const groqModel = () => process.env.GROQ_MODEL || "llama-3.3-70b-versatile";

type Turn = { role: "system" | "user" | "assistant"; content: string };

/** Chamada à Groq (API compatível com a da OpenAI). Devolve a Response crua; quem chama trata o erro e o stream. */
export function groqFetch(messages: Turn[], stream: boolean, signal?: AbortSignal): Promise<Response> {
  const key = process.env.GROQ_API_KEY;
  if (!key) throw new Error("Configure GROQ_API_KEY para usar a IA na nuvem.");
  return fetch(process.env.GROQ_URL || "https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    signal: signal ?? AbortSignal.timeout(60_000),
    body: JSON.stringify({ model: groqModel(), messages, stream, temperature: 0.3, max_tokens: 1500 }),
  });
}

export const groqError = async (r: Response) =>
  r.status === 401 ? "A chave da Groq foi recusada (GROQ_API_KEY)."
  : r.status === 429 ? "Limite gratuito da Groq atingido. Tente de novo em instantes."
  : r.status === 404 || r.status === 400 ? `A Groq não aceitou o modelo ${groqModel()}. Troque GROQ_MODEL. ${(await r.text()).slice(0, 200)}`
  : `Erro da Groq (${r.status}).`;

/** Pergunta única, sem streaming, ao provedor ativo (Groq na nuvem, Ollama local). */
export async function askAI(system: string, user: string): Promise<string> {
  if (aiProvider() !== "groq") return askOllama(system, user);
  const r = await groqFetch([{ role: "system", content: system }, { role: "user", content: user }], false);
  if (!r.ok) throw new Error(await groqError(r));
  return ((await r.json()) as { choices?: { message?: { content?: string } }[] }).choices?.[0]?.message?.content ?? "";
}
