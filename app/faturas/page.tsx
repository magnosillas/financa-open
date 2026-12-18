import Link from "next/link";
import { Bars } from "@/components/charts";
import Empty from "@/components/Empty";
import Money from "@/components/Money";
import { ActionForm } from "@/components/Toaster";
import TxList from "@/components/TxList";
import { addMonths, bankColor, byOwnerOpen, groupByCard, institution, isFuture, ME, monthLabel, parseMonth } from "@/lib/analytics";
import { billStatus, cardBill, duplicateCharges, reconcile } from "@/lib/bills";
import { privacy } from "@/lib/privacy";
import { makeRows, type Row } from "@/lib/rows";
import { loadView } from "@/lib/view";
import { saveCard } from "./actions";

export const dynamic = "force-dynamic";

const d = (x: string | null) => (x ? x.split("-").reverse().join("/") : "sem data");
const NEXT = [1, 2, 3, 4, 5, 6];

export default async function Faturas({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const loaded = await loadView();
  if (!loaded) return <Empty />;
  const { s, cards: info, people } = loaded;
  const month = parseMonth((await searchParams).mes);
  const { hidden, brl, text, card: cardName, plot } = await privacy();
  const cards = await Promise.all(
    s.accounts.filter((a) => a.type === "CREDIT").map(async (card) => {
      const bill = cardBill(s, card, month);
      return {
        card,
        bill,
        next: NEXT.map((n) => cardBill(s, card, addMonths(month, n))),
        rows: new Map((await makeRows(loaded, bill.txs)).map((r): [string, Row] => [r.id, r])),
      };
    }),
  );

  return (
    <>
      <h1>Faturas de {monthLabel(month)}: <Money>{brl(cards.reduce((x, c) => x + c.bill.total, 0))}</Money></h1>

      {cards.map(({ card, bill, next, rows }) => {
        const bank = institution(s, card);
        const owners = byOwnerOpen(bill.txs, info);
        const rec = reconcile(bill);
        const dups = duplicateCharges(bill.txs);
        const nextPlot = plot(Math.max(...next.map((b) => b.spend)));
        return (
          <article className="bill" key={card.id}>
            <aside>
              <div className="plastic" style={{ "--c": bankColor(bank) } as React.CSSProperties}>
                <div className="card-head">
                  <b>{bank}</b>
                  <span className="pill">{billStatus(bill.status)}</span>
                </div>
                <div>
                  <div className="value"><Money>{brl(bill.total)}</Money></div>
                  {bill.prepaid > 0.01 && <small>Gasto de {brl(bill.spend)}, com {brl(bill.prepaid)} pago adiantado<br /></small>}
                  {bill.minimum != null && <small>Mínimo {brl(bill.minimum)}</small>}
                </div>
                <div className="card-head">
                  <small>Fecha {d(bill.close)}<br />Vence {d(bill.due)}</small>
                  <small>{hidden ? "•••• ••••" : `•••• ${card.number?.slice(-4) ?? ""}`}</small>
                </div>
              </div>

              <div className="card">
                <div className="line"><span>Fatura anterior</span><Money>{brl(bill.summary.previous)}</Money></div>
                <div className="line"><span>Pagamentos</span><Money>{brl(bill.prepaid - bill.summary.payments)}</Money></div>
                {bill.prepaid > 0.01 && <div className="line"><span>Pago adiantado</span><Money>{brl(-bill.prepaid)}</Money></div>}
                <div className="line"><span>Compras</span><Money>{brl(bill.summary.purchases)}</Money></div>
                <div className="line"><span>IOF e encargos</span><Money>{brl(bill.summary.charges)}</Money></div>
                <div className="line"><span>Estornos e créditos</span><Money>{brl(-bill.summary.credits)}</Money></div>
                <div className="line total"><span>Total</span><Money>{brl(bill.total)}</Money></div>
                {!bill.official && <p className="muted"><small>Valor e datas estimados: o banco ainda não enviou esta fatura fechada.</small></p>}
                {bill.status === "parcial" && <p className="muted"><small>O banco informou {brl(bill.paid)} pagos; o resto passa para a próxima fatura.</small></p>}
                {bill.previousOnTime && <p className="muted"><small>A fatura anterior ainda está no prazo e não entra neste total.</small></p>}
                {rec && (
                  <p className="muted" role={rec.alert ? "alert" : undefined}>
                    <span className={`pill ${rec.ok ? "ok" : rec.alert ? "bad" : "warn"}`}>{rec.ok ? "confere" : `diferença de ${brl(Math.abs(rec.gap))}`}</span>{" "}
                    <small>{rec.ok ? "A soma das compras bate com o total do banco." : rec.gap > 0 ? "O banco cobra mais do que a lista soma: falta compra no histórico deste mês." : "A lista soma mais do que o banco cobra: pode haver compra repetida ou de outra fatura."}</small>
                  </p>
                )}
                {dups.map((x) => (
                  <p className="muted" key={x.ids[0]}><span className="pill warn">possível duplicada</span> <small>{text(x.description)}: {brl(Math.abs(x.amount))} {x.count} vezes em {d(x.date)}. Confira com o banco; duas compras iguais no mesmo dia também acontecem.</small></p>
                ))}
              </div>

              {(owners.length > 1 || owners.some((o) => "open" in o)) && (
                <div className="card">
                  <h2>Compras por pessoa</h2>
                  {owners.map((o, i) => <div className="line" key={i}><span>{o.owner === ME ? "Você" : text(o.owner)}</span><Money>{brl(o.total)}</Money></div>)}
                  <div className="line total"><span>Total das compras</span><Money>{brl(bill.spend)}</Money></div>
                  {Math.abs(bill.spend - bill.summary.purchases) > 0.005 && <p className="muted"><small>Aqui já estão abatidos os estornos e somados IOF e encargos ({brl(bill.spend - bill.summary.purchases)}), por isso difere de "Compras" acima.</small></p>}
                </div>
              )}

              <div className="card">
                <h2>Já comprometido</h2>
                <Bars
                  label="Valor já comprometido nos próximos 6 meses"
                  data={next.map((b) => ({ label: monthLabel(b.month).slice(0, 3), value: nextPlot(b.spend), href: `/faturas?mes=${b.month}`, tip: [{ text: brl(b.spend) }] }))}
                />
                <details>
                  <summary className="muted">Ver valores</summary>
                  {next.map((b) => <div className="line list" key={b.month}><Link href={`/faturas?mes=${b.month}`}>{monthLabel(b.month)}</Link><Money>{brl(b.spend)}</Money></div>)}
                </details>
              </div>
            </aside>

            <div>
              {bill.txs.length === 0 && <div className="card empty"><p>Nenhuma compra nesta fatura.</p></div>}
              {groupByCard(bill.txs).map((g, i) => (
                <section key={i}>
                  <div className="group-head">
                    <h2 style={{ margin: 0 }}>{cardName(g.last4, info, i)}</h2>
                    <Money>{brl(g.total)}</Money>
                  </div>
                  <TxList rows={g.txs.map((t) => rows.get(t.id)!)} groups={s.groups ?? []} locked={hidden} people={people} laterTotal={brl(g.txs.filter(isFuture).reduce((x, t) => x + t.amount, 0))} />
                  {g.last4 && !hidden && (
                    <details style={{ margin: "-2px 4px 16px" }}>
                      <summary className="muted">{people.length > 0 ? "Apelido e quem usa este cartão" : "Apelido deste cartão"}</summary>
                      <ActionForm action={saveCard} done="Cartão salvo" className="nick" key={JSON.stringify(info[g.last4])} style={{ paddingTop: 8 }}>
                        <input type="hidden" name="last4" value={g.last4} />
                        <input name="name" aria-label={`Apelido do cartão ${g.last4}`} placeholder="Apelido" maxLength={30} defaultValue={info[g.last4]?.name ?? ""} />
                        {people.length > 0 && (
                          <select name="owner" aria-label={`Quem usa o cartão ${g.last4}`} defaultValue={info[g.last4]?.owner || ME}>
                            {people.map((o) => <option key={o}>{o}</option>)}
                          </select>
                        )}
                        <button className="ghost">Salvar cartão</button>
                      </ActionForm>
                    </details>
                  )}
                </section>
              ))}
            </div>
          </article>
        );
      })}

    </>
  );
}
