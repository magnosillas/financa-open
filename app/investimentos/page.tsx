import { readSnapshot } from "@/lib/store";
import { overview, savingsBoxes } from "@/lib/analytics";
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
  const s = await readSnapshot();
  if (!s) return <Empty />;

  const { brl, text } = await privacy();
  const boxes = savingsBoxes(s);
  const groups = new Map<string, typeof s.investments>();
  for (const i of s.investments) groups.set(i.type, [...(groups.get(i.type) ?? []), i]);
  const { invested: total, loanDebt: loanTotal } = overview(s);

  return (
    <>
      <h1>Investimentos e dívidas</h1>

      <h2>Investimentos: {brl(total)}</h2>
      <div className="card" style={{ padding: 6, marginBottom: 28 }}>
        <table className="stack">
          <thead>
            <tr><th>Nome</th><th>Tipo</th><th>Vencimento</th><th className="num">Rendimento</th><th className="num">Saldo</th></tr>
          </thead>
          <tbody>
            {boxes.map((b) => (
              <tr key={b.id}>
                <td>{text(b.name)}</td>
                <td data-label="Tipo">Cofrinho no {b.bank}</td>
                <td data-label="Vencimento" className="muted">não tem</td>
                <td data-label="Rendimento" className="num muted">não informado</td>
                <td data-label="Saldo" className="num money">{brl(b.amount)}</td>
              </tr>
            ))}
            {[...groups.entries()].flatMap(([type, list]) =>
              list
                .sort((a, b) => (b.balance ?? 0) - (a.balance ?? 0))
                .map((i) => (
                  <tr key={i.id}>
                    <td>{text(i.name)}</td>
                    <td data-label="Tipo">{TYPE[type] ?? type}{i.subtype ? `, ${i.subtype.replaceAll("_", " ").toLowerCase()}` : ""}</td>
                    <td data-label="Vencimento">{d((i as { dueDate?: unknown }).dueDate)}</td>
                    <td data-label="Rendimento" className={`num money ${(i.amountProfit ?? 0) >= 0 ? "pos" : "neg"}`}>{i.amountProfit != null ? brl(i.amountProfit) : "—"}</td>
                    <td data-label="Saldo" className="num money">{brl(i.balance ?? 0)}</td>
                  </tr>
                )),
            )}
          </tbody>
        </table>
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
