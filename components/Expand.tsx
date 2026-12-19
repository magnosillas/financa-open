"use client";
import { useId, useState } from "react";
import { ChevronRight } from "lucide-react";

/** Linha de grupo que abre e fecha: o resumo vem de fora, o detalhe (children) só aparece aberto. */
export default function Expand({ head, label, children }: { head: React.ReactNode; label: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className="inv-group">
      <button type="button" className="inv-toggle" aria-expanded={open} aria-controls={id} aria-label={`${open ? "Recolher" : "Expandir"} ${label}`} onClick={() => setOpen(!open)}>
        <ChevronRight size={18} aria-hidden className="inv-chev" />
        {head}
      </button>
      <div id={id} hidden={!open} className="inv-lines">{children}</div>
    </div>
  );
}
