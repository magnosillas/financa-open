import Anthropic from "@anthropic-ai/sdk";
import { loadView } from "@/lib/view";
import { financialContext } from "@/lib/context";
import { parseMonth } from "@/lib/analytics";
import { saveChat, type Msg } from "@/lib/chats";
import { privacy } from "@/lib/privacy";
import { aiProvider, groqError, groqFetch, groqPanel, ollamaModel, ollamaUrl, type Turn } from "@/lib/ai";
import { runTool, TOOLS } from "@/lib/aiTools";
import type { Loaded } from "@/lib/view";
import { takeAiQuota } from "@/lib/aiQuota";

const MAX_TURNS = 100;
const MAX_USER_CHARS = 4000;

export const dynamic = "force-dynamic";

const SYSTEM = `Você é o assistente financeiro pessoal do usuário, no estilo de um consultor direto e amigável.
Responda sempre em português do Brasil, de forma curta e prática, com valores em R$.
Baseie-se apenas nos dados abaixo, que vêm das contas dele via Open Finance (Pluggy).
Se a pergunta pedir algo que os dados não mostram, diga isso em vez de inventar.
Transações marcadas "interna" (pagamento de fatura, transferência entre contas próprias, aplicação/resgate) não são gasto nem renda, mas existem: se perguntarem quanto ele guardou em caixinha, cofrinho ou investimento, responda com os valores de "guardado", mês a mês, começando pela média líquida (guardado menos retirado) e citando os depósitos à parte.
Quando fizer contas, mostre o resultado e, em uma linha, de onde veio.`;

const SYSTEM_LOCAL = `${SYSTEM}
Os totais abaixo (por mês, por categoria, saldos) já foram calculados pelo app: copie os valores como estão e nunca some as transações você mesmo.
Se o total pedido não estiver pronto nos dados, diga que não tem esse total.`;

const SYSTEM_GROQ = `${SYSTEM_LOCAL}
Regras de rigor, obrigatórias:
- Valor que não está no resumo você busca com as ferramentas antes de afirmar. Nunca estime nem invente.
- Não conte a mesma coisa duas vezes: uma assinatura já está dentro da categoria Assinaturas, e uma categoria já está dentro do gasto total. Cada economia entra uma só vez, e só some itens distintos.
- Antes de comparar uma economia com a renda ou o gasto, confira os dois números. Nunca diga que uma economia "cobre" o gasto sem a conta fechar.
- O mês atual pode estar incompleto: para sugerir cortes, use também a média dos meses anteriores e diga quando um valor é parcial.
- Formato: respostas curtas (até uns 150 palavras, salvo se pedirem detalhe), listas com "-", **negrito** só em valores e nomes-chave, sem tabelas.`;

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
  if (!Array.isArray(messages) || messages.length === 0 || messages.length > MAX_TURNS || messages.some((m) => typeof m?.content !== "string" || (m.role === "user" && m.content.length > MAX_USER_CHARS)))
    return Response.json({ error: `Mensagem grande demais (máximo ${MAX_USER_CHARS} caracteres por pergunta).` }, { status: 413 });
  // Só a Groq divide uma chave entre várias pessoas; Ollama e Anthropic próprios não entram na cota.
  if (aiProvider() === "groq") {
    const q = await takeAiQuota();
    if (!q.ok) return Response.json({ error: `Você chegou ao limite de ${q.limit} perguntas por dia no assistente. Volta amanhã (a cota é dividida entre todos).` }, { status: 429 });
  }
  const month = parseMonth(mes);
  const context = (compact: boolean, safe = false) => financialContext(loaded, { compact, safe, month });
  const save = (answer: string) => saveChat(chatId, month, [...messages, { role: "assistant", content: answer }]);
  if (aiProvider() === "ollama") return saveAtEnd(await ollamaChat(context(true), messages, req.signal), save);
  if (aiProvider() === "groq") return groqChat(loaded, month, messages, req.signal, save);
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
    return Response.json({ error: "O Ollama não respondeu. Abra o Ollama e tente de novo." }, { status: 500 });
  }
  if (!r.ok || !r.body) {
    const error =
      r.status === 404
        ? `Modelo não encontrado. Rode: ollama pull ${model}`
        : `Erro do Ollama (${r.status}): ${await r.text()}`;
    return Response.json({ error }, { status: 500 });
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

/**
 * Groq: a IA recebe só um resumo pequeno e chama ferramentas para buscar o que a pergunta precisa (até 4 rodadas).
 * A resposta vai por streaming só para poder avisar "aguardando X s" quando o limite por minuto estoura; o texto final chega inteiro.
 * Linhas de aviso terminam em \u0001: a tela mostra o aviso e o apaga quando a resposta começa.
 * Com AI_PRIVATE=1 não há ferramentas: só o resumo "safe" (totais e categorias).
 */
function groqChat(loaded: Loaded, month: string, messages: Msg[], signal: AbortSignal, save: (answer: string) => Promise<void>) {
  const priv = process.env.AI_PRIVATE === "1";
  const enc = new TextEncoder();
  return new Response(
    new ReadableStream({
      async start(ctl) {
        const say = (t: string) => ctl.enqueue(enc.encode(t));
        try {
          const panel = await groqPanel().catch(() => null);
          const u = panel?.usage;
          const usage = u
            ? `\nUso da Groq agora (lido da própria Groq): ${u.requestsLimit - u.requestsLeft} de ${u.requestsLimit} pedidos no dia, ${u.tokensLimit - u.tokensLeft} de ${u.tokensLimit} tokens no último minuto, modelo ${panel!.model}. Os limites do plano grátis são por pedidos por dia e por tokens por minuto (não por hora); uma pergunta usa de 1 a 4 pedidos. Para uso ilimitado, só o plano pago da Groq.`
            : "";
          const context = financialContext(loaded, { compact: true, safe: priv, tx: false, month });
          const turns: Turn[] = [{ role: "system", content: `${SYSTEM_GROQ}${usage}\n\n${context}` }, ...messages.slice(-6)];
          let waits = 0, failed = false;
          for (let round = 0; round < 4; ) {
            const r = await groqFetch(turns, false, signal, priv ? undefined : TOOLS);
            if (r.status === 429 && waits < 2) {
              const wait = Math.ceil(Number(r.headers.get("retry-after")) || 15) + 1;
              if (wait <= 40) {
                waits++;
                for (let t = wait; t > 0; t--) { say(`Limite por minuto da Groq: aguardando ${t} s...\u0001`); await new Promise((ok) => setTimeout(ok, 1000)); }
                continue; // mesma rodada de novo
              }
            }
            if (!r.ok) { say(`Erro: ${await groqError(r)}`); failed = true; break; }
            round++;
            const msg = ((await r.json()) as { choices?: { message?: { content?: string | null; tool_calls?: { id: string; function: { name: string; arguments: string } }[] } }[] }).choices?.[0]?.message;
            const calls = msg?.tool_calls;
            if (!calls?.length) {
              const answer = msg?.content?.trim() || "(A IA não respondeu. Tente de novo.)";
              // Grava antes de terminar a resposta: na Vercel nada garante rodar depois dela.
              const saveErr = await save(answer).then(() => "", () => "\n\n(Não consegui salvar esta conversa no histórico.)");
              say(answer + saveErr);
              ctl.close();
              return;
            }
            turns.push({ role: "assistant", content: msg?.content ?? null, tool_calls: calls });
            for (const c of calls) {
              let out: string;
              try { out = runTool(c.function.name, JSON.parse(c.function.arguments || "{}"), loaded); } catch (e) { out = `Erro na ferramenta: ${(e as Error).message}`; }
              turns.push({ role: "tool", tool_call_id: c.id, content: out.slice(0, 3500) });
            }
          }
          if (!failed) say("(A IA fez consultas demais sem concluir. Reformule a pergunta.)");
        } catch (e) {
          try { say(`Erro: ${(e as Error).message}`); } catch { /* cliente saiu */ }
        }
        try { ctl.close(); } catch { /* já fechado */ }
      },
    }),
    { headers: { "Content-Type": "text/plain; charset=utf-8" } },
  );
}
