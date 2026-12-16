import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import Chat from "@/components/Chat";
import ChatList from "@/components/ChatList";
import { monthLabel } from "@/lib/analytics";
import { isChatId, listChats, readChat } from "@/lib/chats";
import { privacy } from "@/lib/privacy";
import { aiProvider, groqModel, ollamaModel } from "@/lib/ai";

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
  return (
    <>
      <h1>Assistente</h1>
      <div className="muted" style={{ marginBottom: 16 }}>
        {provider === "ollama"
          ? `IA local: ${ollamaModel()} (Ollama). Modelos pequenos erram: confira os valores nas outras telas.`
          : provider === "groq"
            ? `IA na nuvem: ${groqModel()} (Groq). Vão só totais, categorias e datas: nunca transações, nomes, números de conta ou cartão. O que você digitar na pergunta também é enviado. Confira os valores nas outras telas.`
            : "IA: Claude (Anthropic). Um resumo dos seus dados é enviado para a API."}
      </div>
      <div className="assistant">
        <ChatList
          open={chat}
          chats={chats.map((c) => ({
            id: c.id,
            title: c.title,
            info: `${new Date(c.updatedAt).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}, sobre ${monthLabel(c.month)}`,
          }))}
        />
        <Chat key={chat} id={chat} initial={saved?.messages ?? []} />
      </div>
    </>
  );
}
