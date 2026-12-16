import Link from "next/link";
import CategoryIcon from "@/components/CategoryIcon";
import { Bars } from "@/components/charts";
import Empty from "@/components/Empty";
import Money from "@/components/Money";
import { addMonths, byCategory, monthLabel, parseMonth, spendingByCard } from "@/lib/analytics";
import { groupInfo, type Group } from "@/lib/categories";
import { NO_CARD, type TxFilter } from "@/lib/links";
import { privacy } from "@/lib/privacy";
import { loadView } from "@/lib/view";

export const dynamic = "force-dynamic";

type Series = { id: string; name: string; group?: Group; filter?: TxFilter; values: number[]; total: number };
const add = (a: number[], b: number[]) => a.map((v, i) => v + b[i]);

/** Uma linha por id, do maior total para o menor; do 9º em diante vira uma só. */
function series(rows: { id: string; value: number }[][], show: (id: string) => Pick<Series, "name" | "group" | "filter">, other: string): Series[] {
  const map = new Map<string, number[]>();
  rows.forEach((row, i) => {
    for (const { id, value } of row) {
      const v = map.get(id) ?? rows.map(() => 0);
      v[i] += value;
      map.set(id, v);
    }
  });
  const all = [...map].map(([id, values]) => ({ id, ...show(id), values, total: values.reduce((a, b) => a + b, 0) })).sort((a, b) => b.total - a.total);
  const rest = all.slice(8);
  if (rest.length < 2) return all;
  const values = rest.map((r) => r.values).reduce(add);
  return [...all.slice(0, 8), { id: "resto", name: `${other} (${rest.length})`, values, total: values.reduce((a, b) => a + b, 0) }];
}

export default async function Relatorios({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const loaded = await loadView();
  if (!loaded) return <Empty />;
  const { s, view, mine, split, cards } = loaded;
  const month = parseMonth((await searchParams).mes);
  const { card } = await privacy();
  const months = Array.from({ length: 12 }, (_, i) => addMonths(month, i - 11));

  const cats = series(
    months.map((m) => byCategory(view, m).map((c) => ({ id: c.id, value: c.total }))),
    (id) => ({ name: groupInfo(s, id).name, group: groupInfo(s, id), filter: { cat: id } }),
    "Outras categorias",
  );
  const byCard = months.map((m) => spendingByCard(view, m));
  // Posição fixa por cartão: no modo demonstração o nome vira "Cartão N" e não pode mudar de um mês para outro.
  const order = [...new Set(byCard.flat().map((c) => c.last4))].sort();
  const cardSeries = series(
    byCard.map((r) => r.map((c) => ({ id: String(order.indexOf(c.last4)), value: c.total }))),
    (id) => ({ name: card(order[Number(id)], cards, Number(id)), filter: { cartao: order[Number(id)] ?? NO_CARD } }),
    "Outros cartões",
  );

  return (
    <>
      <h1>12 meses até {monthLabel(month)}</h1>
      <p className="muted">{split && (mine ? "Só os seus gastos. " : "Gastos de todos. ")}Cada gráfico tem a própria escala: a barra mais alta é o maior mês dele.
        Toque numa barra para ver as transações daquele mês.</p>
      <p>
        <Link className="btn" href={`/exportar?mes=${month}`}>Exportar {monthLabel(month)}: PDF e planilha</Link>
      </p>
      <Block title="Por categoria" months={months} list={cats} />
      <Block title="Por cartão" months={months} list={cardSeries} />
    </>
  );
}

async function Block({ title, months, list }: { title: string; months: string[]; list: Series[] }) {
  const { brl, plot, link } = await privacy();
  const volta = `/relatorios?mes=${months[months.length - 1]}`;
  const href = (x: Series, i: number) => (x.filter && x.values[i] !== 0 ? link({ ...x.filter, mes: months[i], volta }) : undefined);
  return (
    <section style={{ marginBottom: 36 }}>
      <h2>{title}</h2>
      {list.length === 0 && <p className="muted">Sem gastos no período.</p>}
      <div className="minis">
        {list.map((x) => {
          const max = Math.max(...x.values);
          const p = plot(max);
          return (
            <div className="card" key={x.id}>
              <div className="card-head">{x.group && <CategoryIcon group={x.group} small />}<b>{x.name}</b></div>
              <div className="stat"><div className="value"><Money>{brl(x.total)}</Money></div></div>
              <small className="muted">Média {brl(x.total / months.length)} por mês, maior {brl(max)}</small>
              <Bars
                label={`${x.name}, gasto por mês; valores na tabela abaixo`}
                color={x.group?.color}
                height={96}
                data={x.values.map((v, i) => ({ label: monthLabel(months[i]), value: p(Math.max(0, v)), href: href(x, i), tip: [{ text: brl(v) }] }))}
              />
            </div>
          );
        })}
      </div>
      {list.length > 0 && (
        <details style={{ marginTop: 16 }}>
          <summary>Ver em tabela</summary>
          <div style={{ overflowX: "auto" }} tabIndex={0} role="region" aria-label={`Tabela ${title.toLowerCase()}`}>
            <table>
              <thead><tr><th>Nome</th>{months.map((m) => <th className="num" key={m}>{monthLabel(m)}</th>)}</tr></thead>
              <tbody>
                {list.map((x) => <tr key={x.id}><td>{x.name}</td>{x.values.map((v, i) => <td className="num money" key={months[i]}>{href(x, i) ? <Link className="go" href={href(x, i)!}>{brl(v)}</Link> : brl(v)}</td>)}</tr>)}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </section>
  );
}
