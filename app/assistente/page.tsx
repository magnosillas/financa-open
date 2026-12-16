import { randomUUID } from "node:crypto";
import Link from "next/link";
import { redirect } from "next/navigation";
import Chat from "@/components/Chat";
import ChatList from "@/components/ChatList";
import { monthLabel } from "@/lib/analytics";
import { isChatId, listChats, readChat } from "@/lib/chats";
import { privacy } from "@/lib/privacy";
import { aiProvider, groqModel, ollamaModel, readGroqLog, readGroqUsage } from "@/lib/ai";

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
  const usage = provider === "groq" ? await readGroqUsage() : null;
  const log = provider === "groq" ? await readGroqLog() : null;
  return (
    <>
      <h1>Assistente</h1>
      <div className="muted" style={{ marginBottom: 16 }}>
        {provider === "ollama"
          ? `IA local: ${ollamaModel()} (Ollama). Modelos pequenos erram: confira os valores nas outras telas.`
          : provider === "groq"
            ? <>
                <b>IA na nuvem: Groq</b> ({log?.model ?? groqModel()}). {process.env.AI_PRIVATE === "1"
                  ? "Vão só totais, categorias e datas: sem transações, nomes nem números de conta ou cartão."
                  : "Cada pergunta envia à Groq um resumo pequeno; para detalhes ela consulta suas transações, faturas e totais sob demanda, e só o que a consulta devolve sai do app."}{" "}
                Pelos termos da Groq, o que você envia não é usado para treinar modelos. Confira os valores nas outras telas.
                <div style={{ marginTop: 6 }}>
                  {usage
                    ? <>Uso do plano grátis: {usage.requestsLimit - usage.requestsLeft} de {usage.requestsLimit} pedidos hoje; {usage.tokensLimit - usage.tokensLeft} de {usage.tokensLimit} tokens neste minuto (visto às {new Date(usage.at).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" })}). <Link href="/assistente/uso">Ver o painel de uso</Link></>
                    : "Uso do plano grátis: aparece depois da primeira pergunta."}
                </div>
              </>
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
