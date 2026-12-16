import Anthropic from "@anthropic-ai/sdk";
import { loadView } from "@/lib/view";
import { financialContext } from "@/lib/context";
import { parseMonth } from "@/lib/analytics";
import { saveChat, type Msg } from "@/lib/chats";
import { privacy } from "@/lib/privacy";
import { aiProvider, groqError, groqFetch, ollamaModel, ollamaUrl } from "@/lib/ai";

export const dynamic = "force-dynamic";

const SYSTEM = `Você é o assistente financeiro pessoal do usuário, no estilo de um consultor direto e amigável.
Responda sempre em português do Brasil, de forma curta e prática, com valores em R$.
Baseie-se apenas nos dados abaixo, que vêm das contas dele via Open Finance (Pluggy).
Se a pergunta pedir algo que os dados não mostram, diga isso em vez de inventar.
Transações marcadas "interna" (pagamento de fatura, transferência entre contas próprias, aplicação/resgate) não são gasto nem renda.
Quando fizer contas, mostre o resultado e, em uma linha, de onde veio.`;

const SYSTEM_LOCAL = `${SYSTEM}
Os totais abaixo (por mês, por categoria, saldos) já foram calculados pelo app: copie os valores como estão e nunca some as transações você mesmo.
Se o total pedido não estiver pronto nos dados, diga que não tem esse total.`;

export async function POST(req: Request) {
  try {
    return await handle(req);
  } catch (e) {
    console.error("chat:", e);
    return Response.json({ error: `Erro interno: ${(e as Error).message || "sem detalhe"}` }, { status: 500 });
  }
}

async function handle(req: Request) {
  if (aiProvider() === "off") return Response.json({ error: "A IA está desligada neste ambiente." }, { status: 403 });
  if ((await privacy()).hidden) return Response.json({ error: "Assistente desligado no modo demonstração." }, { status: 403 });
  const loaded = await loadView();
  if (!loaded) return Response.json({ error: "Sincronize os dados primeiro." }, { status: 400 });

  const { messages, mes, chatId } = (await req.json()) as { messages: Msg[]; mes?: string; chatId: string };
  const month = parseMonth(mes);
  const context = (compact: boolean, safe = false) => financialContext(loaded, { compact, safe, month });
  const save = (answer: string) => saveChat(chatId, month, [...messages, { role: "assistant", content: answer }]);
  if (aiProvider() === "ollama") return saveAtEnd(await ollamaChat(context(true), messages, req.signal), save);
  if (aiProvider() === "groq") return saveAtEnd(await groqChat(context(true, process.env.AI_PRIVATE === "1"), messages, req.signal), save);
  const client = new Anthropic(); // lê ANTHROPIC_API_KEY (ou login do `ant auth login`)

  const stream = client.beta.messages.stream({
    model: "claude-opus-5-5",
    max_tokens: 16000,
    output_config: { effort: "medium" },
    // Se o modelo recusar por algum filtro de segurança, a API tenta de novo em outro modelo.
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system: [
      { type: "text", text: SYSTEM },
      // O contexto financeiro é grande e igual entre perguntas: fica em cache.
      { type: "text", text: context(false), cache_control: { type: "ephemeral" } },
    ],
    messages: messages.slice(-20),
  });

  const encoder = new TextEncoder();
  const body = new ReadableStream({
    async start(controller) {
      try {
        for await (const event of stream) {
          if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
            controller.enqueue(encoder.encode(event.delta.text));
          }
        }
        const final = await stream.finalMessage();
        if (final.stop_reason === "refusal") {
          controller.enqueue(encoder.encode("\n\n(O modelo não respondeu a essa pergunta.)"));
        } else if (final.stop_reason === "max_tokens") {
          controller.enqueue(encoder.encode("\n\n(Resposta cortada por tamanho.)"));
        }
      } catch (e) {
        const msg =
          e instanceof Anthropic.AuthenticationError || /authentication method/i.test(String((e as Error)?.message))
            ? "Configure ANTHROPIC_API_KEY no .env.local para usar o assistente."
            : e instanceof Anthropic.RateLimitError
              ? "Limite de uso da API atingido. Tente de novo em instantes."
              : e instanceof Anthropic.APIError
                ? `Erro da API: ${e.message}`
                : `Erro: ${(e as Error).message}`;
        controller.enqueue(encoder.encode(`\n\n${msg}`));
      } finally {
        controller.close();
      }
    },
  });

  return saveAtEnd(new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8" } }), save);
}

/** Repassa a resposta e grava a conversa antes de encerrar; se for interrompida, não grava. */
function saveAtEnd(r: Response, save: (answer: string) => Promise<void>): Response {
  if (!r.ok || !r.body) return r;
  const decoder = new TextDecoder();
  let answer = "";
  const tee = new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      answer += decoder.decode(chunk, { stream: true });
      controller.enqueue(chunk);
    },
    async flush(controller) {
      try {
        if (answer.trim()) await save(answer);
      } catch {
        controller.enqueue(new TextEncoder().encode("\n\n(Não consegui salvar esta conversa no histórico.)"));
      }
    },
  });
  return new Response(r.body.pipeThrough(tee), { headers: r.headers });
}

async function ollamaChat(context: string, messages: Msg[], signal: AbortSignal) {
  const model = ollamaModel();
  let r: Response;
  try {
    r = await fetch(`${ollamaUrl()}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal,
      body: JSON.stringify({
        model,
        stream: true,
        // O qwen3:4b sempre raciocina; com true, o raciocínio vem em message.thinking e não aparece no chat.
        think: true,
        messages: [
          { role: "system", content: `${SYSTEM_LOCAL}\n\n${context}` },
          ...messages.slice(-10),
        ],
        // shortcut: 8k de contexto cabe inteiro em 6 GB de VRAM; aumentar só com placa maior.
        options: { num_ctx: 8192, temperature: 0.3 },
      }),
    });
  } catch {
    return Response.json({ error: "O Ollama não respondeu. Abra o Ollama e tente de novo." }, { status: 503 });
  }
  if (!r.ok || !r.body) {
    const error =
      r.status === 404
        ? `Modelo não encontrado. Rode: ollama pull ${model}`
        : `Erro do Ollama (${r.status}): ${await r.text()}`;
    return Response.json({ error }, { status: 502 });
  }

  const encoder = new TextEncoder();
  const reader = r.body.getReader();
  const decoder = new TextDecoder();
  const body = new ReadableStream({
    async start(controller) {
      const send = (line: string) => {
        if (!line.trim()) return;
        const j = JSON.parse(line) as { message?: { content?: string }; error?: string; done_reason?: string };
        if (j.error) throw new Error(j.error);
        if (j.message?.content) controller.enqueue(encoder.encode(j.message.content));
        if (j.done_reason === "length") controller.enqueue(encoder.encode("\n\n(Resposta cortada por tamanho.)"));
      };
      try {
        // Cada linha é um JSON; um pedaço da rede pode cortar a linha no meio.
        let buf = "";
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          const lines = (buf + decoder.decode(value, { stream: true })).split("\n");
          buf = lines.pop() ?? "";
          lines.forEach(send);
        }
        send(buf);
      } catch (e) {
        if (!signal.aborted) controller.enqueue(encoder.encode(`\n\nErro do Ollama: ${(e as Error).message}`));
      } finally {
        if (!signal.aborted) controller.close();
      }
    },
  });
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}

/** Groq: recebe o mesmo contexto compacto do Ollama (ou a versão "safe", só totais, com AI_PRIVATE=1). Stream no formato SSE da OpenAI. */
async function groqChat(context: string, messages: Msg[], signal: AbortSignal) {
  let r: Response;
  try {
    r = await groqFetch(
      [{ role: "system", content: `${SYSTEM_LOCAL}\n\n${context}` }, ...messages.slice(-10)],
      true,
      signal,
    );
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 503 });
  }
  if (!r.ok || !r.body) return Response.json({ error: await groqError(r) }, { status: 502 });

  const encoder = new TextEncoder();
  const reader = r.body.getReader();
  const decoder = new TextDecoder();
  const body = new ReadableStream({
    async start(controller) {
      const send = (line: string) => {
        if (!line.startsWith("data:") || line.includes("[DONE]")) return;
        const j = JSON.parse(line.slice(5)) as { choices?: { delta?: { content?: string }; finish_reason?: string }[] };
        const c = j.choices?.[0];
        if (c?.delta?.content) controller.enqueue(encoder.encode(c.delta.content));
        if (c?.finish_reason === "length") controller.enqueue(encoder.encode("\n\n(Resposta cortada por tamanho.)"));
      };
      try {
        let buf = "";
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          const lines = (buf + decoder.decode(value, { stream: true })).split("\n");
          buf = lines.pop() ?? "";
          lines.forEach(send);
        }
        send(buf);
      } catch (e) {
        if (!signal.aborted) controller.enqueue(encoder.encode(`\n\nErro da Groq: ${(e as Error).message}`));
      } finally {
        if (!signal.aborted) controller.close();
      }
    },
  });
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
