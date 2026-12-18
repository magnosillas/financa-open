import BudgetForm from "@/components/BudgetForm";
import BudgetRow from "@/components/BudgetRow";
import EditLimit from "@/components/EditLimit";
import Empty from "@/components/Empty";
import { ActionForm } from "@/components/Toaster";
import { aiProvider } from "@/lib/ai";
import { cardNumber, ME, monthLabel, parseMonth } from "@/lib/analytics";
import { budgetUsage } from "@/lib/budgets";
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
  const { hidden, card } = await privacy();
  const usage = budgetUsage(view, await readBudgets(), month);
  const cardNos = [...new Set(s.transactions.map(cardNumber).filter((n) => n != null))].sort();

  return (
    <>
      <h1>Orçamento de {monthLabel(month)}</h1>
      <p className="muted">O limite vale para cada mês. {split && (mine ? "Contando só os seus gastos." : "Contando os gastos de todos.")}</p>
      {!hidden && (
        <BudgetForm
          month={month}
          ai={aiProvider() !== "off"}
          categories={(s.groups ?? []).filter((g) => g.id !== "interno" && g.id !== "renda").map((g) => ({ value: `category:${g.id}`, label: g.name }))}
          cards={cardNos.map((n, i) => ({ value: `card:${n}`, label: card(n, cards, i) }))}
        />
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
            {!hidden && <EditLimit target={`${u.kind}:${u.key}`} limit={u.limit} month={month} ai={aiProvider() !== "off"} />}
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
