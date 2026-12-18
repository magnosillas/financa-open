"use client";
import { useState, useTransition } from "react";
import { suggestLimit } from "@/app/orcamento/actions";
import { toast } from "./Toaster";

/** Campo do limite com os botões de sugestão. Só preenche o valor: quem salva é o formulário em volta. */
export default function LimitField({ target, month, defaultValue }: { target: string; month: string; defaultValue?: number }) {
  const [value, setValue] = useState(defaultValue != null ? String(defaultValue) : "");
  const [note, setNote] = useState("");
  const [busy, start] = useTransition();
  const ask = () =>
    start(async () => {
      try {
        const r = await suggestLimit(target, month);
        if (r.value) setValue(String(r.value));
        setNote(r.note);
      } catch {
        toast("Não consegui sugerir agora.", true);
      }
    });
  return (
    <>
      <input name="limit" type="number" inputMode="decimal" min="0.01" step="0.01" required placeholder="Limite por mês (R$)" aria-label="Limite por mês em reais" value={value} onChange={(e) => setValue(e.target.value)} />
      <button type="button" className="ghost" disabled={busy || !target} onClick={ask}>{busy ? "Calculando…" : "Sugerir"}</button>
      {note && <small className="muted" role="status" style={{ flexBasis: "100%" }}>{note}</small>}
    </>
  );
}
