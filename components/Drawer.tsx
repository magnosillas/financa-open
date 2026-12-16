"use client";
import { X } from "lucide-react";
import { useEffect, useRef } from "react";

/** Gaveta à direita no computador, folha embaixo no celular. O <dialog> cuida de foco e Esc. */
export default function Drawer({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} className="drawer" aria-label={title} onClose={onClose} onClick={(e) => e.target === ref.current && onClose()}>
      {open && (
        <div className="drawer-in">
          <header>
            <h2>{title}</h2>
            <button type="button" className="icon" aria-label="Fechar" onClick={onClose}><X size={20} /></button>
          </header>
          {children}
        </div>
      )}
    </dialog>
  );
}
