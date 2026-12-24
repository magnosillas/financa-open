"use client";
import { RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "./Toaster";

const STALE = 3 * 60 * 60 * 1000;
let autoStarted = false; // o menu do celular monta outra cópia deste botão

/** syncedAt em ms; bankDates diz até quando vão os dados de cada banco. */
export default function SyncButton({ syncedAt, bankDates }: { syncedAt: number | null; bankDates: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  // Ao abrir o app com dados de mais de 3h, sincroniza sozinho.
  useEffect(() => {
    if (!autoStarted && syncedAt && Date.now() - syncedAt > STALE) {
      autoStarted = true;
      call(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function call(auto = false) {
    setBusy(true);
    try {
      const r = await fetch(`/api/sync${auto ? "?auto=1" : ""}`, { method: "POST" });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? r.statusText);
      if (j.unchanged) return; // nenhum banco renovou: a tela já está em dia
      if (j.errors?.length) toast(`Sincronizado com ${j.errors.length} aviso(s)`, true);
      else toast(`Sincronizado: ${j.transactions} transações`);
      router.refresh();
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button className="tool" onClick={() => call()} disabled={busy} title="Sincronizar">
        <RefreshCw size={19} aria-hidden="true" />
        <span className="label">{busy ? "Sincronizando…" : "Sincronizar"}</span>
      </button>
      <small className="muted">{bankDates ? `Dados dos bancos: ${bankDates}` : "Ainda sem dados"}</small>
    </>
  );
}
