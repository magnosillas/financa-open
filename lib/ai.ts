import "server-only";

/** AI_PROVIDER manda (off desliga a IA, para a nuvem); sem ele, usa a Anthropic se houver chave e o Ollama se não houver. */
export function aiProvider(): "ollama" | "anthropic" | "off" {
  const p = process.env.AI_PROVIDER?.trim();
  if (p === "ollama" || p === "anthropic" || p === "off") return p;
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
