"use client";
import dynamic from "next/dynamic";
import { useState } from "react";
import { toast } from "./Toaster";
import { itemConnected, newConnectToken } from "@/app/conta/actions";

// O widget da Pluggy mexe no window: só carrega no navegador.
const PluggyConnect = dynamic(() => import("react-pluggy-connect").then((m) => m.PluggyConnect), { ssr: false });

/** Abre o widget Pluggy Connect. Sem `updateItem` conecta um banco novo; com ele, reconecta aquele. */
export default function ConnectBank({ updateItem, label = "Conectar banco", sandbox = false, ghost = false }: { updateItem?: string; label?: string; sandbox?: boolean; ghost?: boolean }) {
  const [token, setToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const open = async () => {
    setBusy(true);
    try {
      setToken(await newConnectToken(updateItem));
    } catch {
      toast("Não consegui abrir a conexão. Confira as credenciais da Pluggy.", true);
    }
    setBusy(false);
  };
  return (
    <>
      <button type="button" className={ghost ? "ghost" : undefined} onClick={open} disabled={busy}>{busy ? "Abrindo…" : label}</button>
      {token && (
        <PluggyConnect
          connectToken={token}
          updateItem={updateItem}
          includeSandbox={sandbox}
          language="pt"
          onSuccess={async ({ item }) => {
            setToken(null);
            try {
              await itemConnected(item.id);
              toast(updateItem ? "Banco reconectado" : "Banco conectado. Clique em Sincronizar para trazer os dados.");
            } catch {
              toast("Conectou, mas não consegui guardar o banco. Tente de novo.", true);
            }
          }}
          onError={() => { toast("A conexão falhou. Tente de novo.", true); }}
          onClose={() => setToken(null)}
        />
      )}
    </>
  );
}
