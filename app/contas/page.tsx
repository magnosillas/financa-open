import Link from "next/link";
import Empty from "@/components/Empty";
import Money from "@/components/Money";
import { appTz, institution, parseMonth, savingsBoxes } from "@/lib/analytics";
import { privacy } from "@/lib/privacy";
import { readSnapshot } from "@/lib/store";

export const dynamic = "force-dynamic";

const when = (x: unknown) => new Date(String(x)).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: appTz() });

export default async function Contas({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const s = await readSnapshot();
  if (!s) return <Empty />;
  const { hidden, brl, text, account } = await privacy();
  const month = parseMonth((await searchParams).mes);
  const boxes = savingsBoxes(s);
  const bank = s.accounts.filter((a) => a.type === "BANK");
  const cards = s.accounts.filter((a) => a.type === "CREDIT");

  return (
    <>
      <h1>Contas e cartões</h1>

      <h2>Contas</h2>
      <div className="grid g2" style={{ marginBottom: 28 }}>
        {bank.map((a) => (
          <section className="card" key={a.id}>
            <b>{institution(s, a)}</b>
            <div className="muted">{a.subtype === "SAVINGS_ACCOUNT" ? "Poupança" : "Conta corrente"} {text(a.number)}</div>
            <div className="stat"><div className="value"><Money tone="auto">{brl(a.balance)}</Money></div></div>
            {boxes.filter((b) => b.accountId === a.id).map((b) => (
              <div className="line" key={b.id}><span>Cofrinho {text(b.name)}</span><Money>{brl(b.amount)}</Money></div>
            ))}
          </section>
        ))}
      </div>

      <h2>Cartões de crédito</h2>
      <div className="grid g2" style={{ marginBottom: 28 }}>
        {cards.map((c) => {
          const cd = c.creditData;
          const used = cd?.creditLimit ? (c.balance / cd.creditLimit) * 100 : 0;
          return (
            <section className="card" key={c.id}>
              <b>{hidden ? account(s, c) : `${institution(s, c)}, ${account(s, c)}`}</b>
              <div className="muted">{cd?.brand ?? ""} {cd?.level ?? ""}</div>
              <div className="stat"><div className="value"><Money>{brl(c.balance)}</Money></div></div>
              <p className="muted"><small>Limite usado, com as parcelas que ainda vão vencer</small></p>
              {!!cd?.creditLimit && (
                <>
                  <div className="bar"><div style={{ width: `${Math.min(100, used)}%`, background: used > 80 ? "var(--red)" : undefined }} /></div>
                  <div className="line"><span>Limite total</span><Money>{brl(cd.creditLimit)}</Money></div>
                  <div className="line"><span>Disponível</span><Money>{brl(cd.availableCreditLimit ?? 0)}</Money></div>
                  <div className="line"><span>Usado</span><span>{used.toFixed(0)}%</span></div>
                </>
              )}
              <div className="list"><Link href={`/faturas?mes=${month}`}>Ver faturas</Link></div>
            </section>
          );
        })}
      </div>

      <h2>Conexões com os bancos</h2>
      <div className="grid g2">
        {s.items.map((i) => (
          <section className="card" key={i.id}>
            <div className="card-head">
              <b>{i.connector?.name}</b>
              <span className={`pill ${i.status === "UPDATED" ? "ok" : "bad"}`}>{i.status === "UPDATED" ? "atualizada" : i.status}</span>
            </div>
            <div className="line"><span className="muted">Última coleta</span><span>{i.lastUpdatedAt ? when(i.lastUpdatedAt) : "ainda não houve"}</span></div>
            {i.nextAutoSyncAt && <div className="line"><span className="muted">Próxima automática</span><span>{when(i.nextAutoSyncAt)}</span></div>}
            {i.consentExpiresAt && <div className="line"><span className="muted">Autorização vale até</span><span>{new Date(i.consentExpiresAt).toLocaleDateString("pt-BR", { timeZone: "UTC" })}</span></div>}
            {!hidden && <small className="muted" style={{ overflowWrap: "anywhere" }}>{i.id}</small>}
          </section>
        ))}
      </div>
    </>
  );
}
