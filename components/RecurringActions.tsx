import { markRecurring } from "@/app/agenda/actions";
import { ActionForm } from "./Toaster";

/** Os dois botões de cada recorrente. Não mostrar no modo demonstração: a chave vem do nome da loja. */
export default function RecurringActions({ id }: { id: string }) {
  return (
    <details className="recurring">
      <summary className="muted">Não vai mais cobrar?</summary>
      <div className="actions">
        <ActionForm action={markRecurring} done="Marcada como cancelada. Aviso se voltar a cobrar.">
          <input type="hidden" name="key" value={id} />
          <input type="hidden" name="status" value="cancelada" />
          <button className="ghost">Cancelei</button>
        </ActionForm>
        <ActionForm action={markRecurring} done="Não conta mais como assinatura">
          <input type="hidden" name="key" value={id} />
          <input type="hidden" name="status" value="ignorar" />
          <button className="ghost">Não é assinatura</button>
        </ActionForm>
      </div>
    </details>
  );
}
