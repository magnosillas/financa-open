import { loadView } from "@/lib/view";
import { investmentsByBank, overview } from "@/lib/analytics";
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

const d = (x: unknown) => (x ? new Date(String(x)).toLocaleDateString("pt-BR") : "—");

export default async function Investimentos() {
  const loaded = await loadView();
  if (!loaded) return <Empty />;
  const { s } = loaded;

  const { brl, text } = await privacy();
  const banks = investmentsByBank(s);
  const { invested: total, loanDebt: loanTotal } = overview(s);

  return (
    <>
      <h1>Investimentos e dívidas</h1>

      <h2>Investimentos: {brl(total)}</h2>
      <div className="invest">
        {banks.map((b) => (
          <section className="card" key={b.bank}>
            <div className="card-head">
              <h2 style={{ margin: 0 }}>{text(b.bank)}</h2>
              <b className="money">{brl(b.total)}</b>
            </div>
            <table className="stack">
              <tbody>
                {b.boxes.map((x) => (
                  <tr key={x.id}>
                    <td>{text(x.name)}<br /><small className="muted">Cofrinho</small></td>
                    <td data-label="Saldo" className="num money">{brl(x.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {b.types.map((g) => (
              <details key={g.type} open={g.items.length === 1}>
                <summary>
                  <span>{TYPE[g.type] ?? g.type}{g.items.length > 1 ? <small className="muted"> · {g.items.length} aplicações</small> : null}</span>
                  <span className="num money">{brl(g.total)}</span>
                </summary>
                <table className="stack">
                  <thead>
                    <tr><th>Nome</th><th>Vencimento</th><th className="num">Rendimento</th><th className="num">Saldo</th></tr>
                  </thead>
                  <tbody>
                    {[...g.items].sort((x, y) => (y.balance ?? 0) - (x.balance ?? 0)).map((i) => (
                      <tr key={i.id}>
                        <td>{text(i.name)}{i.subtype ? <><br /><small className="muted">{i.subtype.replaceAll("_", " ").toLowerCase()}</small></> : null}</td>
                        <td data-label="Vencimento">{d((i as { dueDate?: unknown }).dueDate)}</td>
                        <td data-label="Rendimento" className={`num money ${(i.amountProfit ?? 0) >= 0 ? "pos" : "neg"}`}>{i.amountProfit != null ? brl(i.amountProfit) : "—"}</td>
                        <td data-label="Saldo" className="num money">{brl(i.balance ?? 0)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </details>
            ))}
          </section>
        ))}
      </div>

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
