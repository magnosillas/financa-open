"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import Md from "./Md";

type Msg = { role: "user" | "assistant"; content: string };

const SUGESTOES = [
  "Quanto gastei esse mês e com o quê?",
  "Quais assinaturas eu estou pagando?",
  "Comparando com o mês passado, onde gastei mais?",
  "Quanto vai vir na próxima fatura de cada cartão?",
  "Quanto eu ainda devo nos empréstimos?",
  "Me dá 3 ideias pra economizar com base nos meus gastos",
];

export default function Chat({ id, initial, onDone }: { id: string; initial: Msg[]; onDone?: () => void }) {
  const router = useRouter();
  const mes = useSearchParams().get("mes");
  const [msgs, setMsgs] = useState<Msg[]>(initial);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => { box.current?.scrollTo(0, box.current.scrollHeight); }, []); // abre a conversa já no fim

  async function send(text: string) {
    if (!text.trim() || busy) return;
    const next: Msg[] = [...msgs, { role: "user", content: text.trim() }];
    setMsgs([...next, { role: "assistant", content: "" }]);
    setInput("");
    setBusy(true);
    try {
      const r = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: next, mes, chatId: id }),
      });
      if (!r.ok || !r.body) {
        const raw = await r.text().catch(() => "");
        let msg = "";
        try { msg = JSON.parse(raw).error; } catch { /* corpo não é JSON */ }
        throw new Error(msg || `HTTP ${r.status}${raw ? `: ${raw.replace(/<[^>]*>/g, " ").trim().slice(0, 200)}` : ""}`);
      }
      const reader = r.body.getReader();
      const dec = new TextDecoder();
      let acc = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        acc += dec.decode(value, { stream: true });
        // Avisos temporários (ex.: "aguardando 12 s") terminam em \u0001 e somem quando a resposta começa.
        const parts = acc.split("\u0001");
        const shown = parts[parts.length - 1] || parts[parts.length - 2] || "";
        setMsgs([...next, { role: "assistant", content: shown }]);
        box.current?.scrollTo(0, box.current.scrollHeight);
      }
      router.refresh();
      onDone?.();
    } catch (e) {
      setMsgs([...next, { role: "assistant", content: `Erro: ${(e as Error).message}` }]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="chat">
      <div className="msgs" ref={box}>
        {msgs.length === 0 && (
          <div className="sugs">
            {SUGESTOES.map((s) => (
              <button key={s} onClick={() => send(s)}>{s}</button>
            ))}
          </div>
        )}
        {msgs.map((m, i) => (
          <div key={i} className={`m ${m.role}`}>{!m.content ? "…" : m.role === "assistant" ? <Md text={m.content} /> : m.content}</div>
        ))}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
      >
        <textarea
          rows={1}
          enterKeyHint="send"
          value={input}
          placeholder="Pergunte sobre seu dinheiro…"
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              send(input);
            }
          }}
        />
        <button disabled={busy} aria-label="Enviar">Enviar</button>
      </form>
    </div>
  );
}
