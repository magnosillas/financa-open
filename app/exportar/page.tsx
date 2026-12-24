import Empty from "@/components/Empty";
import PrintButton from "@/components/PrintButton";
import { accountLabel, appTz, byCategory, monthKey, monthLabel, monthly, parseMonth, spendingByCard, txName } from "@/lib/analytics";
import { budgetUsage } from "@/lib/budgets";
import { groupInfo, groupOf } from "@/lib/categories";
import { privacy } from "@/lib/privacy";
import { readBudgets } from "@/lib/store";
import { loadView } from "@/lib/view";

export const dynamic = "force-dynamic";

export default async function Exportar({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const loaded = await loadView();
  if (!loaded) return <Empty />;
  const { s, view, mine, split, cards } = loaded;
  const month = parseMonth((await searchParams).mes);
  const { hidden, brl, text, card } = await privacy();
  if (hidden) return <div className="card empty">Desligado no modo demonstração.</div>;
  const total = monthly(view, 1000, month).find((m) => m.month === month) ?? { income: 0, expense: 0 };
  const cats = byCategory(view, month);
  const cardNos = spendingByCard(view, month);
  const budgets = budgetUsage(view, await readBudgets(), month);
  const acc = new Map(s.accounts.map((a) => [a.id, a]));
  const txs = view.transactions.filter((t) => monthKey(t.date) === month).sort((a, b) => String(a.date).localeCompare(String(b.date)));

  return (
    <div className="report">
      <div className="noprint" style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 16 }}>
        <PrintButton />
        <a className="btn ghost" href={`/api/export?mes=${month}`}>Baixar planilha (CSV)</a>
        <span className="muted">No diálogo de impressão, escolha "Salvar como PDF".</span>
      </div>
      <h1>Minhas finanças: {monthLabel(month)}</h1>
      <p className="muted">{split ? (mine ? "Só os seus gastos." : "Gastos de todos.") : ""} Gerado em {new Date().toLocaleDateString("pt-BR", { timeZone: appTz() })}.</p>
      <h2>Resumo</h2>
      <table><tbody>
        <tr><td>Entradas</td><td className="num">{brl(total.income)}</td></tr>
        <tr><td>Saídas</td><td className="num">{brl(total.expense)}</td></tr>
        <tr><td><b>Sobra</b></td><td className="num"><b>{brl(total.income - total.expense)}</b></td></tr>
      </tbody></table>
      <h2>Gastos por categoria</h2>
      <table><tbody>{cats.map((c) => <tr key={c.id}><td>{groupInfo(s, c.id).name}</td><td className="num">{brl(c.total)}</td></tr>)}</tbody></table>
      {cardNos.length > 0 && (<><h2>Gastos por cartão</h2>
        <table><tbody>{cardNos.map((c, i) => <tr key={c.last4 ?? i}><td>{card(c.last4, cards, i)}</td><td className="num">{brl(c.total)}</td></tr>)}</tbody></table></>)}
      {budgets.length > 0 && (<><h2>Orçamento</h2>
        <table><tbody>{budgets.map((u, i) => <tr key={i}><td>{u.kind === "card" ? card(u.key, cards, i) : groupInfo(s, u.key).name}</td><td className="num">{brl(u.spent)} de {brl(u.limit)} ({Math.round((u.spent / u.limit) * 100)}%)</td></tr>)}</tbody></table></>)}
      <h2>Transações ({txs.length})</h2>
      <table className="tx"><thead><tr><th>Data</th><th>Descrição</th><th>Categoria</th><th>Conta</th><th className="num">Valor</th></tr></thead>
        <tbody>{txs.map((t) => (
          <tr key={t.id}><td>{String(t.date).slice(8, 10)}/{String(t.date).slice(5, 7)}</td><td>{text(txName(t))}</td><td>{groupOf(s, t).name}</td><td>{text(accountLabel(acc.get(t.accountId)))}</td>
            <td className="num">{t.type === "CREDIT" ? "+" : "−"}{brl(Math.abs(t.amount))}</td></tr>
        ))}</tbody></table>
    </div>
  );
}
