"use client";
import { useState } from "react";
import { saveBudget } from "@/app/orcamento/actions";
import LimitField from "./LimitField";
import { ActionForm } from "./Toaster";

/** Edita o valor de um limite que já existe. */
export default function EditLimit({ target, limit, month, ai }: { target: string; limit: number; month: string; ai: boolean }) {
  const [open, setOpen] = useState(false);
  if (!open) return <button type="button" className="ghost" onClick={() => setOpen(true)}>Editar</button>;
  return (
    <ActionForm action={async (f) => { await saveBudget(f); setOpen(false); }} done="Limite atualizado" style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
      <input type="hidden" name="target" value={target} />
      <LimitField target={target} month={month} defaultValue={limit} ai={ai} />
      <button>Salvar</button>
      <button type="button" className="ghost" onClick={() => setOpen(false)}>Cancelar</button>
    </ActionForm>
  );
}
