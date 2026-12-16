import Empty from "@/components/Empty";
import Money from "@/components/Money";
import RecurringActions from "@/components/RecurringActions";
import { ActionForm } from "@/components/Toaster";
import { agenda, type AgendaEvent } from "@/lib/agenda";
import { txName } from "@/lib/analytics";
import { privacy } from "@/lib/privacy";
import { recurring, subscriptions } from "@/lib/recurring";
import { loadView } from "@/lib/view";
import { markRecurring } from "./actions";

export const dynamic = "force-dynamic";

const KIND = { fecha: "Fatura fecha", vence: "Fatura vence", recorrente: "Recorrente", emprestimo: "Empréstimo vence" };
const dm = (d: string) => `${d.slice(8)}/${d.slice(5, 7)}`;

export default async function Agenda() {
  const loaded = await loadView();
  if (!loaded) return <Empty />;
  const { s, view, mine, split } = loaded;
  const { hidden, brl, text, account } = await privacy();
  const days = new Map<string, AgendaEvent[]>();
  for (const e of agenda(s, view)) days.set(e.date, [...(days.get(e.date) ?? []), e]);

  const stopped = recurring(view).filter((r) => r.state === "parada");
  const marks = Object.entries(s.recurring ?? {});
  const fixed = subscriptions(view).sort((a, b) => a.next.localeCompare(b.next));
  const fixedTotal = fixed.reduce((x, r) => x + r.amount, 0);

  return (
    <>
      <h1>Próximos 60 dias</h1>
      <p className="muted">
        Sempre a partir de hoje. As faturas aparecem inteiras{split && `; os recorrentes ${mine ? "são só os seus" : "são de todos"}`}. Recorrente no cartão
        também entra na fatura, então não some os dois.
      </p>
      {fixed.length > 0 && (
        <section className="card" style={{ marginBottom: 12 }}>
          <h2>Contas fixas e assinaturas</h2>
          <p className="muted">Detectadas nas suas cobranças: {fixed.length} ativas, <b>{brl(fixedTotal)}</b> por mês. O app avisa 2 dias antes de cada uma cobrar, e 3 dias antes de cada fatura vencer.</p>
          {fixed.map((r) => (
            <div key={r.key} className="line">
              <span><b>{text(r.name.split("|").pop())}</b><br /><small className="muted">próxima perto de {dm(r.next)}</small></span>
              <Money>{brl(r.amount)}</Money>
            </div>
          ))}
        </section>
      )}
      {stopped.length > 0 && (
        <section className="card" style={{ marginBottom: 12 }}>
          <h2>Possivelmente canceladas</h2>
          <p className="muted">Passaram do dia e não cobraram, então saíram da previsão. Se cobrarem de novo, voltam sozinhas.</p>
          {stopped.map((r, i) => (
            <div key={i} style={{ padding: "4px 0" }}>
              <div className="line">
                <span><b>{text(r.name.split("|").pop())}</b><br /><small className="muted">Última em {dm(r.last)}; a de {dm(r.next)} não veio</small></span>
                <Money>{brl(r.amount)}</Money>
              </div>
              {!hidden && <RecurringActions id={r.key} />}
            </div>
          ))}
        </section>
      )}
      {days.size === 0 && <div className="card empty"><p>Nada previsto para os próximos 60 dias.</p></div>}
      {[...days].map(([date, events]) => (
        <section key={date}>
          <div className="day"><span>{new Date(`${date}T12:00:00`).toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" })}</span></div>
          <div className="card" style={{ marginBottom: 12, paddingBlock: 10 }}>
            {events.map((e, i) => (
              <div key={i}>
                <div className="line">
                  <span>
                    <b>{e.card ? account(s, e.card) : text(e.name?.split("|").pop())}</b>{" "}
                    <span className={`pill ${e.kind === "vence" || e.kind === "emprestimo" ? "warn" : ""}`}>{KIND[e.kind]}</span>
                    {e.late && <><br /><small className="muted">Esperado e ainda não cobrado</small></>}
                  </span>
                  <span><Money>{`${e.kind === "recorrente" ? "~" : ""}${brl(e.amount)}`}</Money>{e.open && <><br /><small className="muted">até agora</small></>}</span>
                </div>
                {e.key && !hidden && <RecurringActions id={e.key} />}
                {!!e.installments?.length && (
                  <details className="muted">
                    <summary>Inclui {e.installments.length} parcela(s): {brl(e.installments.reduce((x, t) => x + t.amount, 0))}</summary>
                    {e.installments.map((t) => (
                      <div className="line" key={t.id}>
                        <span>{text(txName(t))} {t.creditCardMetadata?.totalInstallments ? <span className="pill">{t.creditCardMetadata.installmentNumber}/{t.creditCardMetadata.totalInstallments}</span> : null}</span>
                        <Money>{brl(t.amount)}</Money>
                      </div>
                    ))}
                  </details>
                )}
              </div>
            ))}
          </div>
        </section>
      ))}
      {marks.length > 0 && !hidden && (
        <details className="later">
          <summary>Marcadas por você ({marks.length})</summary>
          <div className="card">
            {marks.map(([key, m]) => (
              <div className="line" key={key} style={{ alignItems: "center" }}>
                <span>{m.name} <span className="pill">{m.status === "cancelada" ? "cancelada" : "não é assinatura"}</span></span>
                <ActionForm action={markRecurring} done="Marcação desfeita">
                  <input type="hidden" name="key" value={key} />
                  <input type="hidden" name="status" value="" />
                  <button className="ghost" aria-label={`Desfazer marcação de ${m.name}`}>Desfazer</button>
                </ActionForm>
              </div>
            ))}
          </div>
        </details>
      )}
    </>
  );
}
