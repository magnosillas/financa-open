import Link from "next/link";
import { aiProvider } from "@/lib/ai";
import Alerts from "@/components/Alerts";
import BudgetRow from "@/components/BudgetRow";
import CategoryIcon from "@/components/CategoryIcon";
import { Donut, InOut } from "@/components/charts";
import Go from "@/components/Go";
import Empty from "@/components/Empty";
import Money from "@/components/Money";
import RecurringActions from "@/components/RecurringActions";
import SummaryButton from "@/components/SummaryButton";
import WorthChart from "@/components/WorthChart";
import {
  addMonths, byCategory, byOwner, ME, monthLabel, monthly, overview, parseMonth, spendingByCard, today, topMerchants,
} from "@/lib/analytics";
import { billStatus, cardBill } from "@/lib/bills";
import { budgetUsage } from "@/lib/budgets";
import { groupInfo } from "@/lib/categories";
import { forecast } from "@/lib/forecast";
import { cashOutlook, categoryOutlook } from "@/lib/outlook";
import { NO_CARD, txHref } from "@/lib/links";
import { privacy } from "@/lib/privacy";
import { recurring } from "@/lib/recurring";
import { readBudgets, readHistory, readSummaries } from "@/lib/store";
import { loadAlerts, loadView } from "@/lib/view";

export const dynamic = "force-dynamic";

const STATUS = { paga: "ok", adiantada: "ok", parcial: "warn", fechada: "warn", aberta: "", futura: "" } as const;

export default async function Home({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const loaded = await loadView();
  if (!loaded) return <Empty />;
  const { s, view, mine, scope, cards: names } = loaded;

  const { hidden, brl, text, account, card: cardName, plot, link } = await privacy();
  const o = overview(s);
  const month = parseMonth((await searchParams).mes);
  const label = monthLabel(month);
  const volta = `/?mes=${month}`;
  const months = monthly(view, 6, month);
  const cur = months.find((m) => m.month === month) ?? { income: 0, expense: 0 };
  const last = monthly(view, 1000).find((m) => m.month === addMonths(month, -1))?.expense ?? 0;
  const plan = month === today().slice(0, 7) ? forecast(view) : null;
  const cash = plan ? cashOutlook(s, view) : null;
  const alerts = await loadAlerts(loaded, month);
  const allBudgets = await readBudgets();
  const budgets = budgetUsage(view, allBudgets, month).slice(0, 5);
  const catOutlook = plan ? categoryOutlook(view, allBudgets).slice(0, 6) : [];
  const limits = Object.values(allBudgets.category).reduce((a, b) => a + b, 0);
  const summary = hidden ? undefined : (await readSummaries())[`${month}:${scope}`];

  // Sete categorias e o resto junto: mais fatias que isso ninguém distingue.
  const cats = byCategory(view, month);
  const spentTotal = cats.reduce((x, c) => x + c.total, 0);
  const rest = cats.slice(7);
  const slices = [
    ...cats.slice(0, 7).map((c) => ({ ...c, href: txHref({ mes: month, cat: c.id, volta }) })),
    ...(rest.length ? [{ id: "", name: `Mais ${rest.length} categorias`, icon: "circle" as const, color: "#77728c", total: rest.reduce((x, c) => x + c.total, 0), href: txHref({ mes: month, tipo: "gastos", volta }) }] : []),
  ];
  const share = (n: number) => `${((n / (spentTotal || 1)) * 100).toFixed(0)}%`;
  const slicePlot = plot(spentTotal);
  const colPlot = plot(Math.max(...months.flatMap((m) => [m.income, m.expense])));

  const byCard = spendingByCard(view, month).filter((c) => c.total > 0);
  const others = byOwner(spendingByCard(s, month).flatMap((c) => c.txs), names).filter((x) => x.owner !== ME);
  const bills = s.accounts.filter((a) => a.type === "CREDIT").map((card) => ({ card, bill: cardBill(s, card, month) }));
  const merchants = topMerchants(view, month, 6);
  const subs = recurring(view).filter((r) => r.state !== "cancelada").slice(0, 8);

  return (
    <>
      <h1 className="sr">Visão geral</h1>
      {s.errors.length > 0 && <div className="err">{s.errors.map((e, i) => <div key={i}>{text(e)}</div>)}</div>}

      <div className="home">
        <Hero
          title={`${mine ? "Seus gastos" : "Gastos de todos"} em ${label}`}
          spent={cur.expense}
          income={cur.income}
          worth={o.netWorth}
          fixed={plan ? plan.installments + plan.recurring : 0}
          daily={plan?.daily ?? 0}
          last={last}
          current={!!plan}
        />

        <Alerts {...alerts} month={month} hidden={hidden} wide={!plan} />
        {plan && (
          <section className="card">
            <h2>Como a previsão é feita</h2>
            <Go className="line" href={txHref({ mes: month, tipo: "gastos", volta })}><span>Já gasto</span><Money>{brl(plan.spent)}</Money></Go>
            <div className="line"><span>Parcelas que ainda caem no mês</span><Money>{brl(plan.installments)}</Money></div>
            <Go className="line" href="/agenda"><span>Recorrentes ainda não cobrados</span><Money>{brl(plan.recurring)}</Money></Go>
            <div className="line"><span>Estimativa do resto do mês<br /><small className="muted">média de {brl(plan.perDay)} por dia nos últimos 3 meses × {plan.daysLeft} dias que faltam</small></span><Money>{brl(plan.daily)}</Money></div>
            <div className="line total"><span>Previsão do mês</span><Money>{brl(plan.total)}</Money></div>
            <small className="muted">
              A média não conta parcelas nem recorrentes, que já estão nas linhas de cima.{limits > 0 && ` Seus limites por categoria somam ${brl(limits)}.`}
            </small>
          </section>
        )}

        {plan && cash && (
          <section className="card">
            <h2>Saldo no dia {cash.end.slice(8)}</h2>
            <p className={`bigline${cash.balance < 0 ? " neg" : ""}`} role="status">
              {cash.balance >= 0 ? "Deve sobrar" : "Deve faltar"} <Money>{brl(Math.abs(cash.balance))}</Money>
            </p>
            <div className="line"><span>Saldo nas contas hoje</span><Money>{brl(cash.cash)}</Money></div>
            {cash.income.map((i) => (
              <div className="line" key={i.key}><span>{text(i.name)} <small className="muted">previsto para {i.next.slice(8)}/{i.next.slice(5, 7)}</small></span><Money>{`+ ${brl(i.amount)}`}</Money></div>
            ))}
            {cash.bills.length > 0 && (
              <Go className="line" href={`/faturas?mes=${month}`}><span>Faturas que vencem até o fim do mês</span><Money>{`− ${brl(cash.billsTotal)}`}</Money></Go>
            )}
            {cash.fixedTotal > 0 && <Go className="line" href="/agenda"><span>Contas fixas que ainda cobram</span><Money>{`− ${brl(cash.fixedTotal)}`}</Money></Go>}
            <div className="line"><span>Gastos de débito até lá<br /><small className="muted">média de {brl(cash.perDay)} por dia × {cash.daysLeft} dias</small></span><Money>{`− ${brl(cash.daily)}`}</Money></div>
            <small className="muted">Compras no cartão entram na fatura do mês seguinte. Empréstimos e entradas sem histórico de 2 meses não estão na conta.</small>
          </section>
        )}
        {catOutlook.length > 0 && (
          <section className="card">
            <h2>Categorias com limite: como devem fechar</h2>
            {catOutlook.map((c) => (
              <Go className="line" key={c.id} href={txHref({ mes: month, cat: c.id, volta })}>
                <span>{text(groupInfo(s, c.id).name)} <span className={`pill ${c.over ? "bad" : "ok"}`}>{c.over ? `passa ${brl(-c.gap)}` : `folga de ${brl(c.gap)}`}</span><br /><small className="muted">{brl(c.spent)} agora, projeção {brl(c.projected)} de {brl(c.limit)}</small></span>
                <Money>{brl(c.projected)}</Money>
              </Go>
            ))}
          </section>
        )}

        <section className="card w7">
          <h2>Gastos por categoria</h2>
          {slices.length === 0 ? (
            <p className="muted">Sem gastos em {label}.</p>
          ) : (
            <div className="donut">
              <Donut
                label={`Gastos por categoria em ${label}; valores na lista ao lado`}
                center={brl(spentTotal)}
                data={slices.map((c) => ({ label: c.name, value: slicePlot(c.total), color: c.color, href: c.href, tip: [{ text: `${brl(c.total)}, ${share(c.total)} do mês` }] }))}
              />
              <div className="legend">
                {slices.map((c, i) => (
                  <Link key={i} href={c.href}>
                    <CategoryIcon group={c} small />
                    <span>{c.name}</span>
                    <span className="num"><Money>{brl(c.total)}</Money></span>
                    <small className="muted">{share(c.total)}</small>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </section>

        <section className="card w5">
          <div className="card-head">
            <h2><Link href={`/faturas?mes=${month}`}>Faturas de {label}</Link></h2>
            <b><Money>{brl(bills.reduce((x, b) => x + b.bill.total, 0))}</Money></b>
          </div>
          {bills.map(({ card, bill }) => {
            const limit = card.creditData?.creditLimit;
            const used = limit ? (card.balance / limit) * 100 : 0;
            return (
              <div key={card.id} style={{ padding: "8px 0" }}>
                <div className="line">
                  <span>{account(s, card)} <span className={`pill ${STATUS[bill.status]}`}>{billStatus(bill.status)}</span></span>
                  <Money>{brl(bill.total)}</Money>
                </div>
                {bill.prepaid > 0.01 && <small className="muted">Gasto de {brl(bill.spend)}, com {brl(bill.prepaid)} pago adiantado</small>}
                {!!limit && (
                  <>
                    <div className="bar"><div style={{ width: `${Math.min(100, used)}%`, background: used > 80 ? "var(--red)" : undefined }} /></div>
                    <small className="muted">{used.toFixed(0)}% do limite usado hoje</small>
                  </>
                )}
              </div>
            );
          })}
          {others.map((x, i) => (
            <div className="line total" key={i}>
              <span>{text(x.owner)} gastou nos seus cartões<br /><small className="muted">{mine ? "fora dos seus gastos" : "já incluído nos gastos"}</small></span>
              <Money>{brl(x.total)}</Money>
            </div>
          ))}
        </section>

        <section className="card w7">
          <div className="card-head">
            <h2>Entradas e saídas</h2>
            <div className="key muted">
              <Link className="go" href={txHref({ mes: month, tipo: "entradas", volta })}><span><span className="dot" style={{ background: "var(--green)" }} />Entradas de {label}</span></Link>
              <Link className="go" href={txHref({ mes: month, tipo: "gastos", volta })}><span><span className="dot" style={{ background: "var(--red)" }} />Saídas de {label}</span></Link>
            </div>
          </div>
          <InOut
            data={months.map((m) => ({
              label: monthLabel(m.month),
              in: colPlot(m.income),
              out: colPlot(m.expense),
              inHref: txHref({ mes: m.month, tipo: "entradas", volta }),
              outHref: txHref({ mes: m.month, tipo: "gastos", volta }),
              tip: [{ text: `Entradas ${brl(m.income)}`, color: "var(--green)" }, { text: `Saídas ${brl(m.expense)}`, color: "var(--red)" }],
            }))}
          />
        </section>

        <section className="card w5">
          <h2><Link href={`/orcamento?mes=${month}`}>Orçamento</Link></h2>
          {budgets.length === 0 ? (
            <p className="muted list">Nenhum limite ainda. <Link href={`/orcamento?mes=${month}`}>Criar o primeiro limite</Link></p>
          ) : (
            <div className="grid">{budgets.map((u, i) => <BudgetRow key={i} u={u} s={s} cards={names} i={i} month={month} volta={volta} />)}</div>
          )}
        </section>

        <section className={hidden ? "card w12" : "card"}>
          <div className="card-head"><h2>Patrimônio</h2><b><Money tone="auto">{brl(o.netWorth)}</Money></b></div>
          <WorthChart history={await readHistory()} />
          <div className="line"><span>Saldo em contas</span><Money tone="auto">{brl(o.cash)}</Money></div>
          <div className="line"><span>Investido, com cofrinhos</span><Money>{brl(o.invested)}</Money></div>
          <div className="line"><span>Limite usado nos cartões</span><Money tone="auto">{brl(-o.cardDebt)}</Money></div>
          <div className="line"><span>Empréstimos</span><Money tone="auto">{brl(-o.loanDebt)}</Money></div>
        </section>

        {!hidden && aiProvider() !== "off" && (
          <section className="card">
            <h2>Resumo da IA</h2>
            {summary ? (
              <>
                <ul style={{ margin: "0 0 12px", paddingLeft: 18 }}>{summary.text.split("\n").map((l, i) => <li key={i} style={{ marginBottom: 6 }}>{l}</li>)}</ul>
                <p><small className="muted">Gerado em {new Date(summary.createdAt).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}</small></p>
              </>
            ) : (
              <p className="muted">A IA do seu PC escreve de 3 a 5 tópicos com os números desta tela.</p>
            )}
            <SummaryButton key={`${month}${mine}`} month={month} again={!!summary} />
          </section>
        )}

        <section className="card w4">
          <h2>Por cartão</h2>
          {byCard.length === 0 && <p className="muted">Sem compras no cartão em {label}.</p>}
          {byCard.map((c, i) => (
            <Go key={i} style={{ padding: "6px 0" }} href={link({ mes: month, cartao: c.last4 ?? NO_CARD, volta })}>
              <div className="line" style={{ padding: "0 0 5px" }}><span>{cardName(c.last4, names, i)}</span><Money>{brl(c.total)}</Money></div>
              <div className="bar"><div style={{ width: `${(c.total / byCard[0].total) * 100}%` }} /></div>
            </Go>
          ))}
        </section>
        <section className="card w4">
          <h2>Onde mais gastou</h2>
          {merchants.length === 0 && <p className="muted">Sem gastos em {label}.</p>}
          {merchants.map((m, i) => (
            <Go className="line" key={i} href={link({ mes: month, tipo: "gastos", q: m.name, volta })}><span>{text(m.name)} {m.count > 1 && <small className="muted">{m.count} vezes</small>}</span><Money>{brl(m.total)}</Money></Go>
          ))}
        </section>
        <section className="card w4">
          <h2>Recorrentes por mês</h2>
          {subs.length === 0 && <p className="muted">Nada recorrente encontrado ainda.</p>}
          {subs.map((r, i) => (
            <div key={i}>
              <Go className="line" href={link({ todos: "1", q: r.name.split("|").pop(), volta })}>
                <span>{text(r.name.split("|").pop())} {r.state === "parada" ? <span className="pill warn">possivelmente cancelada</span> : <small className="muted">perto de {r.next.slice(8)}/{r.next.slice(5, 7)}</small>}</span>
                <Money>{brl(r.amount)}</Money>
              </Go>
              {!hidden && <RecurringActions id={r.key} />}
            </div>
          ))}
        </section>
      </div>
    </>
  );
}

type HeroProps = { title: string; spent: number; income: number; worth: number; fixed: number; daily: number; last: number; current: boolean };

/** O mês como uma pista: o que já saiu, o que ainda vem e onde o mês passado terminou. */
async function Hero({ title, spent, income, worth, fixed, daily, last, current }: HeroProps) {
  const { brl } = await privacy();
  const total = spent + fixed + daily;
  const max = Math.max(total, last, 1);
  const pct = (n: number) => `${(Math.max(0, n) / max) * 100}%`;
  const diff = last ? ((total - last) / last) * 100 : 0;
  const compare = `${Math.abs(diff).toFixed(0)}% ${diff >= 0 ? "acima" : "abaixo"} do mês anterior`;
  return (
    <section className="hero w12">
      <div>
        <div className="soft">{title}</div>
        <div className="big"><Money>{brl(spent)}</Money></div>
        <dl>
          <div><dt>Entradas</dt><dd><Money>{brl(income)}</Money></dd></div>
          <div><dt>Sobra até aqui</dt><dd className={income - spent < 0 ? "neg" : undefined}><Money>{brl(income - spent)}</Money></dd></div>
          <div><dt>Patrimônio hoje</dt><dd><Money>{brl(worth)}</Money></dd></div>
        </dl>
      </div>
      <div>
        <div style={{ fontSize: "var(--fs-l)", fontWeight: 600 }}>
          {current ? <>Deve fechar em <Money>{brl(total)}</Money></> : "Mês fechado"}
        </div>
        <div className="soft">{last > 0 ? compare : "Sem mês anterior para comparar"}</div>
        <div className="track" aria-hidden="true">
          <span className="spent" style={{ width: pct(spent) }} />
          {fixed > 0 && <span className="fixed" style={{ width: pct(fixed) }} />}
          {daily > 0 && <span className="daily" style={{ width: pct(daily) }} />}
          {last > 0 && <em className={last / max > 0.5 ? "left" : ""} style={{ left: pct(last) }}>mês anterior</em>}
        </div>
        <div className="key">
          <span><span className="dot" style={{ background: "#fff" }} />Já gasto {brl(spent)}</span>
          {fixed > 0 && <span><span className="dot" style={{ background: "rgb(255 255 255 / .62)" }} />Parcelas e recorrentes {brl(fixed)}</span>}
          {daily > 0 && <span><span className="dot" style={{ background: "rgb(255 255 255 / .28)" }} />Estimativa do resto do mês {brl(daily)}</span>}
          {last > 0 && <span><span className="dot" style={{ background: "#ffd27a" }} />Mês anterior {brl(last)}</span>}
        </div>
      </div>
    </section>
  );
}
