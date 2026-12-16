"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { removeChat } from "@/app/assistente/actions";

export default function ChatList({ chats, open }: { chats: { id: string; title: string; info: string }[]; open: string }) {
  const router = useRouter();
  const mes = useSearchParams().get("mes");
  const [confirming, setConfirming] = useState("");
  const href = (id: string) => `/assistente?chat=${id}${mes ? `&mes=${mes}` : ""}`;

  async function remove(id: string) {
    await removeChat(id);
    setConfirming("");
    if (id === open) router.push(href(crypto.randomUUID()));
  }

  return (
    <aside className="chats">
      <button onClick={() => router.push(href(crypto.randomUUID()))}>Nova conversa</button>
      <h2>Conversas</h2>
      {chats.length === 0 && <div className="muted">As conversas aparecem aqui depois da primeira resposta.</div>}
      {chats.map((c) => (
        <div key={c.id} className="chat-item" aria-current={c.id === open ? "true" : undefined}>
          <Link href={href(c.id)} prefetch={false}>
            <span>{c.title}</span>
            <small className="muted">{c.info}</small>
          </Link>
          {confirming === c.id ? (
            <div className="confirm">
              Apagar de vez?
              <button className="danger" onClick={() => remove(c.id)}>Apagar</button>
              <button className="ghost" onClick={() => setConfirming("")}>Cancelar</button>
            </div>
          ) : (
            <button className="ghost" aria-label={`Apagar conversa: ${c.title}`} onClick={() => setConfirming(c.id)}>×</button>
          )}
        </div>
      ))}
    </aside>
  );
}
