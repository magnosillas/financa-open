import BudgetForm from "@/components/BudgetForm";
import BudgetRow from "@/components/BudgetRow";
import EditLimit from "@/components/EditLimit";
import Empty from "@/components/Empty";
import Money from "@/components/Money";
import { ActionForm } from "@/components/Toaster";
import { cardNumber, ME, monthLabel, monthly, parseMonth } from "@/lib/analytics";
import { budgetTotals, budgetUsage, spentShare } from "@/lib/budgets";
import { monthIncome } from "@/lib/outlook";
import { privacy } from "@/lib/privacy";
import { readBudgets } from "@/lib/store";
import { loadView } from "@/lib/view";
import { saveBudget, suggestBudgets } from "./actions";

export const dynamic = "force-dynamic";

export default async function Orcamento({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const loaded = await loadView();
  if (!loaded) return <Empty />;
  const { s, view, mine, split, cards } = loaded;
  const month = parseMonth((await searchParams).mes);
  const { hidden, card, brl } = await privacy();
  const usage = budgetUsage(view, await readBudgets(), month);
  const { received, expected } = monthIncome(view, month);
  const total = budgetTotals(usage, received, expected);
  // Gasto do mês pela mesma conta da Home: estornos abatidos, cofrinhos e transferências internas fora.
  const spentAll = monthly(view, 1000, month).find((m) => m.month === month)?.expense ?? 0;
  const share = spentShare(spentAll, total.limits, total.income);
  const cardNos = [...new Set(s.transactions.map(cardNumber).filter((n) => n != null))].sort();

  return (
    <>
      <h1>Orçamento de {monthLabel(month)}</h1>
      <p className="muted">O limite vale para cada mês. {split && (mine ? "Contando só os seus gastos." : "Contando os gastos de todos.")}</p>
      {!hidden && (
        <BudgetForm
          month={month}
         
          categories={(s.groups ?? []).filter((g) => g.id !== "interno" && g.id !== "renda").map((g) => ({ value: `category:${g.id}`, label: g.name }))}
          cards={cardNos.map((n, i) => ({ value: `card:${n}`, label: card(n, cards, i) }))}
        />
      )}
      {total.limits > 0 && (
        <div className="card">
          <div className="card-head">
            <b>Total do orçamento</b>
            {total.over ? <span className="pill bad">Limites passam das entradas</span> : <span className="pill ok">Dentro das entradas</span>}
          </div>
          <div className="grid" style={{ margin: "8px 0", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))" }}>
            <div className="stat"><small className="muted">Soma dos limites</small><div className="value"><Money>{brl(total.limits)}</Money></div></div>
            <div className="stat"><small className="muted">Entradas do mês</small><div className="value"><Money>{brl(total.income)}</Money></div></div>
            <div className="stat"><small className="muted">Já gasto no mês</small><div className="value"><Money>{brl(spentAll)}</Money></div></div>
          </div>
          {total.committed != null && (
            <>
              <div className="bar" style={{ margin: "5px 0" }}><div style={{ width: `${Math.min(100, total.committed * 100)}%`, background: total.over ? "var(--red)" : "var(--accent)" }} /></div>
              <small className="muted">
                {(total.committed * 100).toFixed(0)}% das entradas já estão em limites.{" "}
                {total.over ? <>Faltam <Money>{brl(-total.free)}</Money> para cobrir os limites.</> : <>Sobram <Money>{brl(total.free)}</Money> sem orçamento.</>}
              </small>
            </>
          )}
          <p className="muted" style={{ margin: "8px 0 0" }}>
            Já gasto: <Money>{brl(spentAll)}</Money>
            {share.ofLimits != null && ` (${(share.ofLimits * 100).toFixed(0)}% do orçado)`}
            {share.ofIncome != null && ` e ${(share.ofIncome * 100).toFixed(0)}% das entradas`}.{" "}
            {share.left >= 0 ? <>Das entradas, sobram <Money>{brl(share.left)}</Money>.</> : <>Gasto passa das entradas em <Money>{brl(-share.left)}</Money>.</>}
            {total.expected > 0 && <> Entradas incluem <Money>{brl(total.expected)}</Money> ainda esperados este mês.</>}
            {total.income === 0 && " Sem entradas registradas neste mês."}
          </p>
        </div>
      )}
      <div className="card">
        {usage.length === 0 && (
          <div className="empty"><p>Nenhum limite ainda. Escolha uma categoria ou um cartão{hidden ? " fora do modo demonstração" : " acima"} e diga quanto quer gastar por mês.</p>
            {!hidden && (
              <ActionForm action={suggestBudgets} done="Limites sugeridos">
                <input type="hidden" name="mes" value={month} />
                <button>Sugerir limites pela média dos últimos 3 meses</button>
              </ActionForm>
            )}
          </div>
        )}
        {usage.map((u, i) => (
          <div key={i} style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center", padding: "12px 0" }}>
            <BudgetRow u={u} s={s} cards={cards} i={i} month={month} volta={`/orcamento?mes=${month}`} />
            {mine && u.kind === "card" && (cards[u.key]?.owner || ME) !== ME && <span className="pill">de outra pessoa: veja em Todos</span>}
            {!hidden && <EditLimit target={`${u.kind}:${u.key}`} limit={u.limit} month={month} />}
            {!hidden && (
              <ActionForm action={saveBudget} done="Limite removido">
                <input type="hidden" name="target" value={`${u.kind}:${u.key}`} />
                <button className="ghost">Remover</button>
              </ActionForm>
            )}
          </div>
        ))}
      </div>
    </>
  );
}
