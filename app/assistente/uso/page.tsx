import Link from "next/link";
import { aiProvider, groqModel, readGroqLog, readGroqUsage } from "@/lib/ai";

export const dynamic = "force-dynamic";

const nf = (n: number) => n.toLocaleString("pt-BR");
const br = () => new Date().toLocaleString("sv-SE", { timeZone: "America/Sao_Paulo", hour12: false });

function Bars({ items, unit }: { items: { label: string; v: number }[]; unit: string }) {
  const max = Math.max(1, ...items.map((i) => i.v));
  return (
    <div style={{ display: "flex", alignItems: "flex-end", gap: 3, height: 110 }}>
      {items.map((i) => (
        <div key={i.label} title={`${i.label}: ${nf(i.v)} ${unit}`} style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "flex-end", height: "100%" }}>
          <div style={{ height: `${(i.v / max) * 100}%`, minHeight: i.v ? 2 : 0, background: "var(--accent)", borderRadius: 3 }} />
        </div>
      ))}
    </div>
  );
}

export default async function Uso() {
  if (aiProvider() !== "groq")
    return (<><h1>Uso da Groq</h1><div className="card empty">A IA deste ambiente não é a Groq.</div></>);
  const [log, usage] = await Promise.all([readGroqLog(), readGroqUsage()]);
  const now = br(), today = now.slice(0, 10);
  const days = Array.from({ length: 14 }, (_, i) => {
    const d = new Date(Date.parse(`${today}T12:00:00Z`) - (13 - i) * 864e5).toISOString().slice(0, 10);
    return { label: d.slice(8) + "/" + d.slice(5, 7), ...(log?.days[d] ?? { req: 0, tok: 0 }) };
  });
  const hours = Array.from({ length: 24 }, (_, h) => ({ label: `${String(h).padStart(2, "0")}h`, ...(log?.hours[`${today} ${String(h).padStart(2, "0")}`] ?? { req: 0, tok: 0 }) }));
  const t = days[13];
  const reqPct = usage ? Math.min(100, ((usage.requestsLimit - usage.requestsLeft) / usage.requestsLimit) * 100) : 0;
  const tokPct = usage ? Math.min(100, ((usage.tokensLimit - usage.tokensLeft) / usage.tokensLimit) * 100) : 0;
  return (
    <>
      <h1>Uso da Groq</h1>
      <div className="muted" style={{ marginBottom: 16 }}>
        Modelo em uso: <b>{log?.model ?? groqModel()}</b>. A conta é uma só para todo mundo que usa o app. <Link href="/assistente">Voltar ao assistente</Link>
      </div>
      <div className="card" style={{ marginBottom: 16 }}>
        <h2>Limites do plano grátis agora</h2>
        {usage ? (
          <>
            <div className="bar-row"><span>Pedidos hoje</span><div className="bar"><div style={{ width: `${reqPct}%` }} /></div><span>{nf(usage.requestsLimit - usage.requestsLeft)} de {nf(usage.requestsLimit)}</span></div>
            <div className="bar-row"><span>Tokens no minuto</span><div className="bar"><div style={{ width: `${tokPct}%` }} /></div><span>{nf(usage.tokensLimit - usage.tokensLeft)} de {nf(usage.tokensLimit)}</span></div>
            <div className="muted">Lido da Groq às {new Date(usage.at).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" })}. O limite diário zera em {usage.resetRequests || "algumas horas"}; o de tokens zera a cada minuto.</div>
          </>
        ) : <div className="muted">Aparece depois da primeira pergunta.</div>}
      </div>
      <div className="card" style={{ marginBottom: 16 }}>
        <h2>Hoje, hora a hora</h2>
        <div className="muted">{nf(t.req)} pedidos e {nf(t.tok)} tokens hoje (cada pergunta pode gerar vários pedidos, um por consulta que a IA faz).</div>
        <Bars items={hours.map((h) => ({ label: h.label, v: h.req }))} unit="pedidos" />
        <div className="muted" style={{ display: "flex", justifyContent: "space-between" }}><span>0h</span><span>12h</span><span>23h</span></div>
      </div>
      <div className="card">
        <h2>Últimos 14 dias</h2>
        <Bars items={days.map((d) => ({ label: d.label, v: d.req }))} unit="pedidos" />
        <div className="muted" style={{ display: "flex", justifyContent: "space-between" }}><span>{days[0].label}</span><span>hoje</span></div>
        <div className="muted" style={{ marginTop: 8 }}>Tokens por dia: {days.filter((d) => d.tok).map((d) => `${d.label} ${nf(d.tok)}`).join(" · ") || "sem uso ainda"}</div>
      </div>
    </>
  );
}
