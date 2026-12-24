import Link from "next/link";
import Empty from "@/components/Empty";
import Money from "@/components/Money";
import { appTz, today } from "@/lib/analytics";
import { resumoDoDia } from "@/lib/hoje";
import { privacy } from "@/lib/privacy";
import { loadView } from "@/lib/view";

export const dynamic = "force-dynamic";

/** A tela do dia a dia, para abrir pelo atalho no celular: saldo, quanto saiu hoje e as últimas compras. */
export default async function Hoje() {
  const loaded = await loadView();
  if (!loaded) return <Empty />;
  const { s, mine, split } = loaded;
  const { brl, text, hidden } = await privacy();
  const r = resumoDoDia(loaded);

  return (
    <>
      <h1>Hoje</h1>
      <section className="card" style={{ marginBottom: 16 }}>
        <div className="muted">Saldo nas contas</div>
        <div className="stat"><div className="value"><Money tone="auto">{brl(r.balance)}</Money></div></div>
        {r.banks.map((a) => (
          <div className="line" key={a.id}><span>{hidden ? "Conta" : a.bank}</span><Money tone="auto">{brl(a.balance)}</Money></div>
        ))}
        {split && mine && <p className="muted"><small>O saldo é da conta inteira, mesmo a compartilhada.</small></p>}
      </section>

      <section className="card" style={{ marginBottom: 16 }}>
        <div className="muted">{mine ? "Você gastou hoje" : "Gastos de todos hoje"}</div>
        <div className="stat"><div className="value"><Money>{brl(r.spentToday)}</Money></div></div>
        <div className="line"><span>Ontem</span><Money>{brl(r.spentYesterday)}</Money></div>
        {r.last.length === 0 && <p className="muted">Nada lançado hoje até agora.</p>}
        {r.last.slice(0, 3).map((t) => (
          <div className="line" key={t.id}>
            <span>{text(t.name)}<br /><small className="muted">{hidden ? "" : t.where}</small></span>
            <Money tone={t.amount > 0 ? "pos" : undefined}>{`${t.amount > 0 ? "+" : ""}${brl(Math.abs(t.amount))}`}</Money>
          </div>
        ))}
        <div className="list"><Link href={`/transacoes?mes=${today().slice(0, 7)}&tipo=gastos`}>Ver todas as transações</Link></div>
      </section>

      <p className="muted"><small>{r.fresh ? `Dados dos bancos: ${r.fresh}.` : `Sincronizado em ${new Date(s.syncedAt).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: appTz() })}.`} Os bancos renovam mais ou menos uma vez por dia, então compras muito recentes podem não aparecer ainda.</small></p>
    </>
  );
}
