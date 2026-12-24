import { readInvestGroups, readSnapshot } from "@/lib/store";
import { portfolio } from "@/lib/portfolio";
import Expand from "@/components/Expand";
import { overview } from "@/lib/analytics";
import { privacy } from "@/lib/privacy";
import Empty from "@/components/Empty";

export const dynamic = "force-dynamic";

const TYPE: Record<string, string> = {
  MUTUAL_FUND: "Fundos",
  SECURITY: "Previdência / títulos",
  EQUITY: "Ações",
  COE: "COE",
  FIXED_INCOME: "Renda fixa",
  ETF: "ETF",
  OTHER: "Outros",
};

// Só a data, gravada como meia-noite UTC: em outro fuso cairia no dia anterior.
const d = (x: unknown) => (x ? new Date(String(x)).toLocaleDateString("pt-BR", { timeZone: "UTC" }) : "—");

export default async function Investimentos() {
  const s = await readSnapshot();
  if (!s) return <Empty />;

  const { brl, text } = await privacy();
  const cards = portfolio(s, await readInvestGroups());
  const { invested: total, loanDebt: loanTotal } = overview(s);

  return (
    <>
      <h1>Investimentos e dívidas</h1>

      <h2>Investimentos: {brl(total)}</h2>
      {cards.map((c) => (
        <section key={c.bank} className="card inv-bank" style={{ padding: 6 }} aria-label={c.bank}>
          <div className="card-head">
            <h3>{c.bank}</h3>
            <span className="money">{brl(c.total)}</span>
          </div>
          {c.groups.map((g) => {
            const share = c.total > 0 ? Math.round((g.total / c.total) * 100) : 0;
            const kind = g.kind === "box" ? "Cofrinho" : (TYPE[g.type] ?? g.type);
            const sub = g.kind === "box" ? `${share}% do ${c.bank}` : `${kind} · ${g.lines.length} ${g.lines.length === 1 ? "aplicação" : "aplicações"}`;
            const head = (
              <>
                <span className="inv-main">
                  <span>{text(g.name)}</span>
                  <small>{sub}</small>
                  {g.kind === "box" && <span className="inv-share" aria-hidden><div style={{ width: `${share}%` }} /></span>}
                </span>
                {g.profit != null && <span className={`money ${g.profit >= 0 ? "pos" : "neg"}`}><small>rende </small>{brl(g.profit)}</span>}
                <span className="money">{brl(g.total)}</span>
              </>
            );
            return g.lines.length > 1 ? (
              <Expand key={g.key} label={g.name} head={head}>
                {g.lines.map((l) => (
                  <div key={l.id} className="inv-line">
                    <span>{l.date ? d(l.date) : "—"} <span className="muted">{text(l.name)}</span></span>
                    <span className="money">
                      {l.profit != null && <span className={`${l.profit >= 0 ? "pos" : "neg"}`}>{brl(l.profit)} </span>}
                      {brl(l.balance)}
                    </span>
                  </div>
                ))}
              </Expand>
            ) : (
              <div key={g.key} className="inv-row">{head}</div>
            );
          })}
        </section>
      ))}

      <h2>Empréstimos e financiamentos: {brl(loanTotal)} em aberto</h2>
      <div className="card" style={{ padding: 6 }}>
        <table className="stack">
          <thead>
            <tr><th>Produto</th><th>Contratado em</th><th>Parcelas</th><th className="num">Valor contratado</th><th className="num">Saldo devedor</th></tr>
          </thead>
          <tbody>
            {s.loans.map((l) => (
              <tr key={l.id}>
                <td>{text(l.productName)}</td>
                <td data-label="Contratado em">{d(l.contractDate)}</td>
                <td data-label="Parcelas">
                  {l.installments?.paidInstallments ?? "?"}/{l.installments?.totalNumberOfInstallments ?? "?"} pagas
                </td>
                <td data-label="Valor contratado" className="num money">{l.contractAmount != null ? brl(l.contractAmount) : "—"}</td>
                <td data-label="Saldo devedor" className="num money neg">{l.payments?.contractOutstandingBalance != null ? brl(l.payments?.contractOutstandingBalance) : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
