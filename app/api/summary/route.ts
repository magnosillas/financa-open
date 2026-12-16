import { aiProvider, askAI } from "@/lib/ai";
import { addMonths, brl, byCategory, monthly, parseMonth, today } from "@/lib/analytics";
import { forecast } from "@/lib/forecast";
import { privacy } from "@/lib/privacy";
import { readSummaries, writeSummaries } from "@/lib/store";
import { checkedBullets } from "@/lib/summary";
import { loadAlerts, loadView } from "@/lib/view";

export const dynamic = "force-dynamic";

const SYSTEM = `Você escreve o resumo mensal de um app de finanças pessoais, em português do Brasil, falando com o usuário como "você".
Responda só com 4 tópicos, um por linha, começando com "- ". Cada tópico é uma frase completa e curta. Sem título, sem introdução.
Tópico 1: quanto gastou e, se houver, a previsão do mês. Tópico 2: entradas comparadas com os gastos. Tópico 3: a categoria que mais pesou. Tópico 4: o aviso mais importante.
Use apenas os fatos dados. Copie os valores exatamente como estão e não faça contas novas.
Não dê conselhos de investimento.`;

export async function POST(req: Request) {
  if (aiProvider() === "off") return Response.json({ error: "A IA está desligada neste ambiente." }, { status: 403 });
  if ((await privacy()).hidden) return Response.json({ error: "Desligado no modo demonstração." }, { status: 403 });
  const loaded = await loadView();
  if (!loaded) return Response.json({ error: "Sincronize os dados primeiro." }, { status: 400 });
  const { view, mine, split, scope } = loaded;
  const month = parseMonth(((await req.json()) as { mes?: string }).mes);
  const current = month === today().slice(0, 7);

  const months = new Map(monthly(view, 1000).map((m) => [m.month, m]));
  const cur = months.get(month) ?? { income: 0, expense: 0 };
  const prev = months.get(addMonths(month, -1)) ?? { income: 0, expense: 0 };
  const prevCats = new Map(byCategory(view, addMonths(month, -1)).map((c) => [c.id, c.total]));
  const facts = [
    `Mês: ${month}${current ? ` (em andamento, hoje é ${today()}; o mês anterior está completo, então não diga que o gasto caiu)` : " (encerrado)"}. ${!split ? "" : mine ? "Só os gastos do usuário." : "Gastos de todas as pessoas."}`,
    `Gastos: ${brl(cur.expense)}. No mês anterior inteiro: ${brl(prev.expense)}.`,
    `Entradas: ${brl(cur.income)}. No mês anterior inteiro: ${brl(prev.income)}.`,
    ...byCategory(view, month).slice(0, 5).map((c) => `Categoria ${c.name}: ${brl(c.total)}; no mês anterior: ${brl(prevCats.get(c.id) ?? 0)}.`),
    // Avisos citam estabelecimentos: com AI_PRIVATE=1 não vão para a nuvem.
    ...(aiProvider() === "groq" && process.env.AI_PRIVATE === "1" ? [] : (await loadAlerts(loaded, month)).open.map((a) => `Aviso: ${a.text}`)),
  ];
  if (current) {
    const p = forecast(view);
    facts.splice(2, 0, `Previsão para o mês inteiro: ${brl(p.total)}, contra ${brl(p.last)} no mês anterior. Ainda faltam ${p.daysLeft} dias.`);
  }

  try {
    const text = checkedBullets(await askAI(SYSTEM, facts.join("\n")), facts.join("\n")).join("\n");
    if (!text) return Response.json({ error: "A IA não devolveu um resumo confiável. Tente de novo." }, { status: 502 });
    await writeSummaries({ ...(await readSummaries()), [`${month}:${scope}`]: { text, createdAt: new Date().toISOString() } });
    return Response.json({ ok: true });
  } catch (e) {
    const offline = e instanceof TypeError; // fetch não conectou
    return Response.json({ error: offline && aiProvider() === "ollama" ? "O Ollama não respondeu. Abra o Ollama e tente de novo." : (e as Error).message }, { status: 502 });
  }
}
