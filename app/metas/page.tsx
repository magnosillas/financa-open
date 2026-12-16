import Empty from "@/components/Empty";
import Money from "@/components/Money";
import { ActionForm } from "@/components/Toaster";
import { savingsBoxes, today } from "@/lib/analytics";
import { goalPlan, monthlySurplus } from "@/lib/goals";
import { privacy } from "@/lib/privacy";
import { readGoals } from "@/lib/store";
import { loadView } from "@/lib/view";
import { addGoal, addSaved, removeGoal } from "./actions";

export const dynamic = "force-dynamic";

const monthName = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("pt-BR", { month: "long", year: "numeric" });

export default async function Metas() {
  const loaded = await loadView();
  if (!loaded) return <Empty />;
  const { s, view } = loaded;
  const { hidden, brl, text } = await privacy();
  const surplus = monthlySurplus(view);
  const goals = (await readGoals()).map((g) => ({ g, p: goalPlan(g, s, surplus) }));
  const need = goals.reduce((x, { p }) => x + (p.perMonth ?? 0), 0);
  const boxes = savingsBoxes(s);

  return (
    <>
      <h1>Metas de economia</h1>
      <p className="muted">
        Sua sobra média nos últimos 3 meses fechados é <b>{brl(surplus)}</b> por mês (entradas menos saídas).
        {need > 0 && <> As metas com prazo pedem <b>{brl(need)}</b> por mês{need > surplus ? ", mais do que sobra: ajuste um prazo ou um valor." : ", e cabe na sua sobra."}</>}
      </p>
      {!hidden && (
        <ActionForm action={addGoal} done="Meta criada" className="filters form-stack">
          <input name="name" required maxLength={60} placeholder="Nome (ex.: viagem, reserva)" aria-label="Nome da meta" />
          <input name="target" type="number" inputMode="decimal" min="0.01" step="0.01" required placeholder="Quanto quer juntar (R$)" aria-label="Valor da meta em reais" />
          <input name="saved" type="number" inputMode="decimal" min="0" step="0.01" placeholder="Já guardado (R$)" aria-label="Já guardado em reais" />
          <input name="deadline" type="month" min={today().slice(0, 7)} aria-label="Prazo (mês)" title="Prazo (opcional)" />
          <select name="box" aria-label="Cofrinho do banco" defaultValue="">
            <option value="">Sem cofrinho ligado</option>
            {boxes.map((b) => <option key={b.id} value={b.id}>{text(`${b.name} (${b.bank})`)}</option>)}
          </select>
          <button>Criar meta</button>
        </ActionForm>
      )}
      {goals.length === 0 && <div className="card empty"><p>Nenhuma meta ainda. Diga o que quer juntar e, se quiser, até quando: o app calcula quanto guardar por mês.</p></div>}
      {goals.map(({ g, p }) => (
        <section key={g.id} className="card" style={{ marginBottom: 12 }}>
          <div className="line">
            <span><b>{text(g.name)}</b><br /><small className="muted">{g.deadline ? `até ${monthName(g.deadline)}` : "sem prazo"}{p.boxName ? ` · inclui o cofrinho ${text(p.boxName)}` : ""}</small></span>
            <span><Money>{brl(p.saved)}</Money> <small className="muted">de {brl(g.target)}</small></span>
          </div>
          <div className="bar" style={{ margin: "10px 0" }}><div style={{ width: `${p.pct}%` }} /></div>
          <div className="muted">
            {p.done ? "Meta batida!" : p.late ? `O prazo passou e faltam ${brl(p.left)}.` : <>Faltam <b>{brl(p.left)}</b>.{" "}
              {p.perMonth != null && <>Guarde <b>{brl(p.perMonth)}</b> por mês ({p.months} {p.months === 1 ? "mês" : "meses"}){p.perMonth > surplus && surplus > 0 ? ", acima da sua sobra média" : ""}.</>}
              {p.perMonth == null && p.eta == null && <>Defina um prazo para ver quanto guardar por mês.</>}
              {p.eta != null && <>No ritmo da sua sobra, chega em cerca de {p.eta} {p.eta === 1 ? "mês" : "meses"}.</>}</>}
          </div>
          {!hidden && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 10 }}>
              <ActionForm action={addSaved} done="Valor somado" className="filters form-stack">
                <input type="hidden" name="id" value={g.id} />
                <input name="delta" type="number" inputMode="decimal" step="0.01" required placeholder="Guardei (R$)" aria-label="Valor guardado agora" />
                <button>Somar</button>
              </ActionForm>
              <ActionForm action={removeGoal} done="Meta removida">
                <input type="hidden" name="id" value={g.id} />
                <button className="ghost">Remover</button>
              </ActionForm>
            </div>
          )}
        </section>
      ))}
    </>
  );
}
