"use client";
import { useState } from "react";
import { saveBudget } from "@/app/orcamento/actions";
import LimitField from "./LimitField";
import { ActionForm } from "./Toaster";

type Opt = { value: string; label: string };

/** Cria um limite: escolhe a categoria ou o cartão e, se quiser, pede uma sugestão de valor. */
export default function BudgetForm({ categories, cards, month, ai }: { categories: Opt[]; cards: Opt[]; month: string; ai: boolean }) {
  const [target, setTarget] = useState("");
  return (
    <ActionForm action={saveBudget} done="Limite salvo" className="filters form-stack">
      <select name="target" aria-label="Categoria ou cartão" required value={target} onChange={(e) => setTarget(e.target.value)}>
        <option value="" disabled>Categoria ou cartão</option>
        <optgroup label="Categorias">{categories.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</optgroup>
        <optgroup label="Cartões">{cards.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</optgroup>
      </select>
      <LimitField target={target} month={month} ai={ai} />
      <button>Salvar limite</button>
    </ActionForm>
  );
}
