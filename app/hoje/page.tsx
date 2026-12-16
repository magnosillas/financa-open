import Link from "next/link";
import Empty from "@/components/Empty";
import Money from "@/components/Money";
import { bankDates, cardIds, institution, isExpense, isRefund, today, totals, txName } from "@/lib/analytics";
import { privacy } from "@/lib/privacy";
import { loadView } from "@/lib/view";

export const dynamic = "force-dynamic";

const day = (t: { date: unknown }) => String(t.date).slice(0, 10);
const addDays = (d: string, n: number) => {
  const x = new Date(`${d}T12:00:00`);
  x.setDate(x.getDate() + n);
  return x.toLocaleDateString("sv-SE");
};

/** A tela do dia a dia, para abrir pelo atalho no celular: saldo, quanto saiu hoje e as últimas compras. */
export default async function Hoje() {
  const loaded = await loadView();
  if (!loaded) return <Empty />;
  const { s, view, mine, split } = loaded;
  const { brl, text, hidden } = await privacy();
  const cards = cardIds(view);
  const hoje = today();
  const ontem = addDays(hoje, -1);

  // As mesmas regras do resto do app: sem transferência interna nem pagamento de fatura, estorno abate, parcela futura fica de fora.
  const of = (d: string) => view.transactions.filter((t) => day(t) === d);
  const spent = (d: string) => totals(of(d), cards).expense;
  const last = of(hoje).filter((t) => isExpense(t) || isRefund(t, cards)).sort((a, b) => String(b.date).localeCompare(String(a.date)) || b.amount - a.amount);

  // Saldo: o que está em conta corrente. Conta compartilhada aparece inteira, o banco não separa quem pôs o quê.
  const banks = s.accounts.filter((a) => a.type === "BANK");
  const total = banks.reduce((x, a) => x + (a.balance ?? 0), 0);
  const fresh = bankDates(s);

  return (
    <>
      <h1>Hoje</h1>
      <section className="card" style={{ marginBottom: 16 }}>
        <div className="muted">Saldo nas contas</div>
        <div className="stat"><div className="value"><Money tone="auto">{brl(total)}</Money></div></div>
        {banks.map((a) => (
          <div className="line" key={a.id}><span>{hidden ? "Conta" : institution(s, a)}</span><Money tone="auto">{brl(a.balance ?? 0)}</Money></div>
        ))}
        {split && mine && <p className="muted"><small>O saldo é da conta inteira, mesmo a compartilhada.</small></p>}
      </section>

      <section className="card" style={{ marginBottom: 16 }}>
        <div className="muted">{mine ? "Você gastou hoje" : "Gastos de todos hoje"}</div>
        <div className="stat"><div className="value"><Money>{brl(spent(hoje))}</Money></div></div>
        <div className="line"><span>Ontem</span><Money>{brl(spent(ontem))}</Money></div>
        {last.length === 0 && <p className="muted">Nada lançado hoje até agora.</p>}
        {last.slice(0, 3).map((t) => (
          <div className="line" key={t.id}>
            <span>{text(txName(t))}</span>
            <Money tone={t.type === "CREDIT" ? "pos" : undefined}>{`${t.type === "CREDIT" ? "+" : ""}${brl(Math.abs(t.amount))}`}</Money>
          </div>
        ))}
        <div className="list"><Link href={`/transacoes?mes=${hoje.slice(0, 7)}&tipo=gastos`}>Ver todas as transações</Link></div>
      </section>

      <p className="muted"><small>{fresh ? `Dados dos bancos: ${fresh}.` : `Sincronizado em ${new Date(s.syncedAt).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}.`} Os bancos renovam mais ou menos uma vez por dia, então compras muito recentes podem não aparecer ainda.</small></p>
    </>
  );
}

