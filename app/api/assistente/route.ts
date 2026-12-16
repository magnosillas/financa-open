import { aiProvider, groqPanel } from "@/lib/ai";
import { chatItem, listChats } from "@/lib/chats";
import { privacy } from "@/lib/privacy";

export const dynamic = "force-dynamic";

/** Estado do assistente lido do servidor: conversas gravadas e uso da Groq. A tela consulta isto depois de cada resposta. */
export async function GET() {
  if ((await privacy()).hidden) return Response.json({ error: "Modo demonstração." }, { status: 403 });
  const [chats, panel] = await Promise.all([listChats(), aiProvider() === "groq" ? groqPanel() : null]);
  return Response.json({ chats: chats.map(chatItem), panel });
}
