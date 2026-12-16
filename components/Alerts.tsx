import { Info, OctagonAlert, TriangleAlert, X } from "lucide-react";
import Link from "next/link";
import { dismissAlert, restoreAlerts } from "@/app/actions";
import type { Alert } from "@/lib/alerts";
import { ActionForm } from "./Toaster";

const LEVEL = {
  critico: [OctagonAlert, "Urgente", "var(--red)"],
  atencao: [TriangleAlert, "Atenção", "var(--amber)"],
  info: [Info, "Informação", "var(--muted)"],
} as const;

export default function Alerts({ open, dismissed, month, hidden, wide }: { open: Alert[]; dismissed: number; month: string; hidden: boolean; wide?: boolean }) {
  return (
    <section className={wide ? "card w12" : "card"}>
      <h2>Avisos</h2>
      {open.length === 0 && <p className="muted">Nenhum aviso neste mês.</p>}
      {open.map((a, i) => {
        const [Icon, label, color] = LEVEL[a.level];
        return (
          <div className="alert" key={i}>
            <Icon size={18} color={color} role="img" aria-label={label} />
            {a.href ? <Link className="go" href={a.href}>{a.text}</Link> : <span>{a.text}</span>}
            {!hidden && (
              <ActionForm action={dismissAlert} done="Aviso dispensado">
                <input type="hidden" name="id" value={a.id} />
                <button className="icon" aria-label={`Dispensar aviso: ${a.text}`}><X size={16} /></button>
              </ActionForm>
            )}
          </div>
        );
      })}
      {dismissed > 0 && !hidden && (
        <ActionForm action={restoreAlerts} done="Avisos de volta">
          <input type="hidden" name="month" value={month} />
          <button className="link muted">Mostrar de novo os {dismissed} dispensado(s)</button>
        </ActionForm>
      )}
    </section>
  );
}
