"use client";
import { Info } from "lucide-react";
import { useState } from "react";
import type { GroqPanel } from "@/lib/ai";
import Chat from "./Chat";
import ChatList from "./ChatList";
import Drawer from "./Drawer";

type Item = { id: string; title: string; info: string };
type Msg = { role: "user" | "assistant"; content: string };
const nf = (n: number) => n.toLocaleString("pt-BR");

function Meter({ label, used, limit, note }: { label: string; used: number; limit: number; note?: string }) {
  const pct = Math.min(100, (used / limit) * 100);
  return (
    <div className="meter" title={note}>
      <div><span>{label}</span><b>{nf(used)} / {nf(limit)}</b></div>
      <div className="bar"><div className={pct >= 80 ? "hot" : ""} style={{ width: `${pct}%` }} /></div>
    </div>
  );
}

function Bars({ items, unit }: { items: { label: string; req: number }[]; unit: string }) {
  const max = Math.max(1, ...items.map((i) => i.req));
  return (
    <div className="bars">
      {items.map((i) => (
        <div key={i.label} title={`${i.label}: ${nf(i.req)} ${unit}`}><div style={{ height: `${(i.req / max) * 100}%`, minHeight: i.req ? 3 : 0 }} /></div>
      ))}
    </div>
  );
}

export default function Assistant(p: { id: string; initial: Msg[]; chats: Item[]; label: string; short: string; detail: string[]; panel: GroqPanel | null }) {
  const [chats, setChats] = useState(p.chats);
  const [panel, setPanel] = useState(p.panel);
  const [info, setInfo] = useState(false);
  const [more, setMore] = useState(false);
  const [unsaved, setUnsaved] = useState(false);

  // Depois de cada resposta, lê do servidor o que ficou gravado: a lista não depende de recarregar a página.
  async function sync() {
    try {
      const r = await fetch("/api/assistente", { cache: "no-store" });
      if (!r.ok) return;
      const j = (await r.json()) as { chats: Item[]; panel: GroqPanel | null };
      setChats(j.chats);
      if (j.panel) setPanel(j.panel);
      setUnsaved(!j.chats.some((c) => c.id === p.id));
    } catch { /* sem rede: mantém o que já está na tela */ }
  }

  const u = panel?.usage;
  return (
    <>
      <div className="ai-bar">
        <div className="ai-id">
          <b>{p.label}</b>
          <span className="muted">· {p.short}</span>
          <button type="button" className="icon" aria-label="Como seus dados são usados" aria-expanded={info} onClick={() => setInfo(!info)}><Info size={18} /></button>
        </div>
        {panel && (
          <button type="button" className="ai-usage" onClick={() => setMore(true)} aria-label="Ver detalhes do uso da Groq">
            {u ? (
              <>
                <Meter label="Pedidos hoje" used={u.requestsLimit - u.requestsLeft} limit={u.requestsLimit} />
                <Meter label="Tokens no minuto" used={u.tokensLimit - u.tokensLeft} limit={u.tokensLimit} note="Lido no último pedido; zera a cada minuto" />
              </>
            ) : <span className="muted">Uso do plano grátis: aparece depois da primeira pergunta</span>}
            <span className="muted">Detalhes</span>
          </button>
        )}
      </div>
      {info && <div className="card ai-info">{p.detail.map((t, i) => <p key={i}>{t}</p>)}</div>}
      <div className="assistant">
        <div>
          <ChatList open={p.id} chats={chats} />
          {unsaved && <div className="muted" style={{ marginTop: 8 }}>Não consegui confirmar que esta conversa foi gravada no servidor.</div>}
        </div>
        <Chat key={p.id} id={p.id} initial={p.initial} onDone={sync} />
      </div>
      {panel && (
        <Drawer open={more} onClose={() => setMore(false)} title="Uso da Groq">
          <div className="usage">
            <p className="muted">Modelo em uso: <b>{panel.model}</b>. A conta da Groq é uma só para todos que usam o app.</p>
            {u ? (
              <>
                <Meter label="Pedidos hoje" used={u.requestsLimit - u.requestsLeft} limit={u.requestsLimit} />
                <Meter label="Tokens no minuto" used={u.tokensLimit - u.tokensLeft} limit={u.tokensLimit} />
                <p className="muted">Limites lidos da própria Groq às {new Date(u.at).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" })}. O limite diário zera em {u.resetRequests || "algumas horas"}.</p>
              </>
            ) : <p className="muted">Os limites aparecem depois da primeira pergunta.</p>}
            <h3>Hoje, por hora</h3>
            <p className="muted">{nf(panel.today.req)} pedidos e {nf(panel.today.tok)} tokens. Uma pergunta pode gerar vários pedidos (um por consulta que a IA faz).</p>
            <Bars items={panel.hours} unit="pedidos" />
            <div className="axis"><span>0h</span><span>12h</span><span>23h</span></div>
            <h3>Últimos 14 dias</h3>
            <Bars items={panel.days} unit="pedidos" />
            <div className="axis"><span>{panel.days[0].label}</span><span>hoje</span></div>
            <p className="muted">Tokens por dia: {panel.days.filter((d) => d.tok).map((d) => `${d.label} ${nf(d.tok)}`).join(" · ") || "sem uso ainda"}.</p>
            <p className="muted">Os limites vêm da Groq. As barras por hora e por dia são a contagem do próprio app, feita desde que este painel existe.</p>
          </div>
        </Drawer>
      )}
    </>
  );
}
