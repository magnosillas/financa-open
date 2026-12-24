"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "./Toaster";

const WORD = "RESTAURAR";
type Picked = { text: string; about: string; locked?: boolean };

/** Lê o arquivo no aparelho, mostra o que tem nele e só envia depois da confirmação. O servidor confere tudo de novo (lib/backup.ts). */
export default function RestoreData() {
  const router = useRouter();
  const [picked, setPicked] = useState<Picked | null>(null);
  const [word, setWord] = useState("");
  const [secret, setSecret] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function pick(file?: File) {
    setPicked(null);
    setError("");
    if (!file) return;
    try {
      const text = await file.text();
      const { exportedAt, account, data, rows } = JSON.parse(text);
      if (rows) return setPicked({ text, locked: true, about: `Cópia trancada de ${new Date(exportedAt).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}, conta ${account}.` });
      const chats = Object.keys(data).filter((k) => k.startsWith("chats/")).length;
      const when = new Date(exportedAt);
      if (Number.isNaN(when.getTime())) throw new Error();
      setPicked({ text, about: `Cópia de ${when.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}, conta ${account}: ${data["snapshot.json"]?.accounts?.length ?? 0} contas, ${data["snapshot.json"]?.transactions?.length ?? 0} lançamentos e ${chats} conversas.` });
    } catch {
      setError("Este arquivo não é uma cópia feita pelo \"Exportar meus dados\".");
    }
  }

  async function send() {
    if (!picked) return;
    setBusy(true);
    setError("");
    try {
      const body = await new Response(new Blob(picked.locked ? ['{"locked":', picked.text, ',"secret":', JSON.stringify(secret), "}"] : [picked.text]).stream().pipeThrough(new CompressionStream("gzip"))).blob();
      const r = await fetch("/api/meus-dados", { method: "POST", headers: { "Content-Type": "application/gzip" }, body });
      if (!r.ok) throw new Error(r.status === 413 ? "A cópia é grande demais para enviar." : (await r.text()) || "Não consegui restaurar.");
      toast("Cópia restaurada. Sincronize para buscar o que é mais novo.");
      setPicked(null);
      setWord("");
      setSecret("");
      router.refresh();
    } catch (e) {
      setError(e instanceof TypeError ? "Sem conexão. Tente de novo." : (e as Error).message);
    }
    setBusy(false);
  }

  return (
    <form onSubmit={(e) => { e.preventDefault(); send(); }}>
      <p className="muted">Escolha um arquivo baixado em Exportar meus dados ou recebido por e-mail. O que está nele entra no lugar do que o app tem hoje; o que ele não traz fica como está. Dá para desfazer depois.</p>
      <p><label className="field">Arquivo da cópia<input type="file" accept=".json,application/json" onChange={(e) => pick(e.target.files?.[0])} /></label></p>
      {picked && (
        <>
          <p>{picked.about}</p>
          {picked.locked && <p><label className="field">Senha de proteção da época, ou código de recuperação<input type="password" value={secret} onChange={(e) => setSecret(e.target.value)} autoComplete="off" /></label></p>}
          <p><label className="field">Digite {WORD} para confirmar<input value={word} onChange={(e) => setWord(e.target.value)} placeholder={WORD} autoComplete="off" /></label></p>
          <button disabled={busy || (picked.locked && !secret) || word.trim().toUpperCase() !== WORD}>{busy ? "Restaurando…" : "Restaurar"}</button>
        </>
      )}
      {error && <p role="alert" style={{ color: "var(--red)" }}>{error}</p>}
    </form>
  );
}
