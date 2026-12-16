import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import Assistant from "@/components/Assistant";
import { chatItem, isChatId, listChats, readChat } from "@/lib/chats";
import { privacy } from "@/lib/privacy";
import { aiProvider, groqPanel, ollamaModel } from "@/lib/ai";

export const dynamic = "force-dynamic";

export default async function Assistente({ searchParams }: { searchParams: Promise<{ chat?: string; mes?: string }> }) {
  if ((await privacy()).hidden)
    return (
      <>
        <h1>Assistente</h1>
        <div className="card empty">Desligado no modo demonstração, porque as respostas citam valores reais. Clique em Mostrar valores para usar.</div>
      </>
    );
  if (aiProvider() === "off")
    return (
      <>
        <h1>Assistente</h1>
        <div className="card empty">A IA está desligada neste ambiente (ela roda só no PC, com o Ollama).</div>
      </>
    );
  const { chat, mes } = await searchParams;
  // Toda conversa tem id na URL desde o começo: recarregar a página não perde nada.
  if (!isChatId(chat)) redirect(`/assistente?${new URLSearchParams({ chat: randomUUID(), ...(mes && { mes }) })}`);
  const [saved, chats] = await Promise.all([readChat(chat), listChats()]);
  const provider = aiProvider();
  const panel = provider === "groq" ? await groqPanel() : null;
  const priv = process.env.AI_PRIVATE === "1";
  const [label, short, detail] =
    provider === "groq"
      ? [
          `Groq · ${panel!.model}`,
          "não treina com seus dados",
          [
            priv
              ? "Vão só totais, categorias e datas: sem transações, nomes nem números de conta ou cartão."
              : "Cada pergunta envia à Groq um resumo pequeno. Para detalhes, a IA consulta suas transações, faturas e totais sob demanda, e só o que a consulta devolve sai do app.",
            "Pelos termos da Groq, o que você envia não é usado para treinar modelos.",
            "A IA pode errar contas: confira os valores nas outras telas.",
          ],
        ]
      : provider === "ollama"
        ? [`IA local · ${ollamaModel()}`, "roda no seu PC", ["Os dados não saem do computador. Modelos pequenos erram: confira os valores nas outras telas."]]
        : ["Claude (Anthropic)", "resumo enviado à API", ["Um resumo dos seus dados é enviado para a API da Anthropic a cada pergunta."]];
  return (
    <>
      <h1>Assistente</h1>
      <Assistant id={chat} initial={saved?.messages ?? []} chats={chats.map(chatItem)} label={label} short={short} detail={detail} panel={panel} />
    </>
  );
}
