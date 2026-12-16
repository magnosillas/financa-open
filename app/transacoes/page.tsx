import { ArrowLeft, Search, X } from "lucide-react";
import Link from "next/link";
import CategoryIcon from "@/components/CategoryIcon";
import Empty from "@/components/Empty";
import FilterChip from "@/components/FilterChip";
import { ActionForm } from "@/components/Toaster";
import TxList from "@/components/TxList";
import { bankDates, cardIds, cardNumber, isExpense, isFuture, isIncome, isInternal, isRefund, monthKey, monthLabel, ME, ownerOfCard, parseMonth, totals, txName } from "@/lib/analytics";
import { groupId, groupOf } from "@/lib/categories";
import { NO_CARD, parseBack, txHref, type TxFilter } from "@/lib/links";
import { privacy } from "@/lib/privacy";
import { makeRows } from "@/lib/rows";
import { readRules } from "@/lib/store";
import type { Transaction } from "@/lib/types";
import { loadView } from "@/lib/view";
import { deleteCategory, deleteRule } from "./actions";

export const dynamic = "force-dynamic";

const MAX = 500;

const TYPES: Record<string, [string, (t: Transaction, cards: Set<string>) => boolean]> = {
  // Com os estornos, para o total bater com o dos gráficos.
  gastos: ["Gastos", (t, cards) => isExpense(t) || isRefund(t, cards)],
  entradas: ["Entradas", isIncome],
  estornos: ["Estornos", isRefund],
  internas: ["Entre minhas contas", isInternal],
};

export default async function Transacoes({ searchParams }: { searchParams: Promise<TxFilter> }) {
  const loaded = await loadView();
  if (!loaded) return <Empty />;
  const { s, view, mine, split, people, cards: names } = loaded;
  const { todos, conta = "", cat = "", cartao = "", tipo = "", q = "", ...sp } = await searchParams;
  const mes = parseMonth(sp.mes);
  const { hidden, brl, account, card } = await privacy();
  const cards = cardIds(s);
  const cardNos = [...new Set(s.transactions.map(cardNumber).filter((n) => n != null))].sort();
  const groups = s.groups ?? [];
  const { rules } = await readRules();

  const back = parseBack(sp.volta);
  const now: TxFilter = { mes, todos, conta, cat, cartao, tipo, q, volta: back?.href };
  const href = (change: TxFilter) => txHref({ ...now, ...change });

  // Quem escolhe o cartão de outra pessoa quer ver esse cartão, mesmo em "Só meus gastos".
  const everyone = !!cartao && ownerOfCard(cartao, names) !== ME;
  const list = (everyone ? s : view).transactions
    .filter((t) => todos || monthKey(t.date) === mes)
    .filter((t) => !conta || t.accountId === conta)
    .filter((t) => !cartao || (cartao === NO_CARD ? cards.has(t.accountId) && !cardNumber(t) && !isInternal(t) : cardNumber(t) === cartao))
    .filter((t) => !cat || groupId(t) === cat)
    .filter((t) => !TYPES[tipo] || TYPES[tipo][1](t, cards))
    .filter((t) => !q || `${t.description} ${t.memo ?? ""} ${t.merchant?.name ?? ""} ${txName(t)}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const past = list.filter((t) => !isFuture(t));
  const later = list.filter(isFuture);
  const { income, expense } = totals(past, cards);

  const shown = past.slice(0, MAX);
  const byDay = new Map<string, Transaction[]>();
  for (const t of shown) {
    const k = String(t.date).slice(0, 10);
    byDay.set(k, [...(byDay.get(k) ?? []), t]);
  }
  const days = Object.fromEntries(
    [...byDay].map(([k, txs]) => {
      const v = totals(txs, cards);
      const parts = [v.expense > 0 && `−${brl(v.expense)}`, v.income > 0 && `+${brl(v.income)}`].filter(Boolean);
      const label = new Date(`${k}T12:00:00`).toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", year: todos ? "numeric" : undefined });
      return [k, { label, total: parts.join("  ") }];
    }),
  );
  const custom = groups.filter((g) => g.custom);
  const filtered = !!(conta || cat || cartao || tipo || q);

  return (
    <>
      {back && <Link className="back" href={back.href}><ArrowLeft size={17} aria-hidden="true" /> Voltar para {back.label}</Link>}
      <h1>Transações, {todos ? "todos os meses" : monthLabel(mes)}</h1>
      <div className="filters">
        <form className="search" role="search">
          {Object.entries(now).map(([k, v]) => k !== "q" && v && <input key={k} type="hidden" name={k} value={v} />)}
          <Search size={17} aria-hidden="true" />
          <input name="q" type="search" key={q} placeholder="Buscar por nome" aria-label="Buscar por nome" defaultValue={hidden ? "" : q} />
        </form>
        <FilterChip
          label="Categoria"
          value={cat}
          options={[{ value: "", label: "Todas as categorias", href: href({ cat: "" }) }, ...groups.map((g) => ({ value: g.id, label: g.name, href: href({ cat: g.id }), icon: <CategoryIcon group={g} small /> }))]}
        />
        {!hidden && (
          <FilterChip
            label="Cartão"
            value={cartao}
            options={[{ value: "", label: "Todos os cartões", href: href({ cartao: "" }) }, ...cardNos.map((n, i) => ({ value: n, label: card(n, names, i), href: href({ cartao: n }) })), { value: NO_CARD, label: card(null, names, 0), href: href({ cartao: NO_CARD }) }]}
          />
        )}
        <FilterChip
          label="Conta"
          value={conta}
          options={[{ value: "", label: "Todas as contas", href: href({ conta: "" }) }, ...s.accounts.map((a) => ({ value: a.id, label: account(s, a), href: href({ conta: a.id }) }))]}
        />
        <FilterChip
          label="Tipo"
          value={tipo}
          options={[{ value: "", label: "Todos os tipos", href: href({ tipo: "" }) }, ...Object.entries(TYPES).map(([k, [label]]) => ({ value: k, label, href: href({ tipo: k }) }))]}
        />
        <Link className={`chip ${todos ? "on" : ""}`} href={href({ todos: todos ? "" : "1" })}>Todos os meses</Link>
        {q && !hidden && <Link className="chip on" href={href({ q: "" })} aria-label={`Tirar busca ${q}`}>“{q}” <X size={16} aria-hidden="true" /></Link>}
        {filtered && <Link className="chip" href={href({ conta: "", cat: "", cartao: "", tipo: "", q: "" })}>Limpar filtros</Link>}
      </div>

      <p className="muted">
        {past.length} transações{split && mine && !everyone && ", só os seus gastos"}. Saídas <b className="neg">{brl(expense)}</b>, entradas <b className="pos">{brl(income)}</b>.
        Estornos já abatidos; dinheiro entre suas contas e parcelas futuras não entram na soma.
        <br />Dados dos bancos: {bankDates(s)}. Compra nova pode levar até um dia para aparecer.
      </p>

      {list.length === 0 ? (
        <div className="card empty"><p>Nenhuma transação com esses filtros.</p></div>
      ) : (
        <TxList rows={await makeRows(loaded, [...shown, ...later])} days={days} groups={groups} locked={hidden} people={people} laterTotal={brl(totals(later, cards).expense)} />
      )}
      {past.length > MAX && <p className="muted">Mostrando as {MAX} mais recentes de {past.length}. Use os filtros para achar as outras.</p>}

      {!hidden && (rules.length > 0 || custom.length > 0) && (
        <div className="grid g2" style={{ marginTop: 24 }}>
          {rules.length > 0 && (
            <section className="card">
              <h2>Regras de categoria</h2>
              {rules.map((r) => (
                <div className="line" key={r.id} style={{ alignItems: "center" }}>
                  <span>{r.match}<br /><small className="muted">vira {groupOf(s, { category: r.category, bankCategory: null } as Transaction).name}{r.card ? `, só no ${card(r.card, names, 0)}` : ""}</small></span>
                  <ActionForm action={deleteRule} done="Regra apagada">
                    <input type="hidden" name="id" value={r.id} />
                    <button className="ghost" aria-label={`Apagar regra ${r.match}`}>Apagar</button>
                  </ActionForm>
                </div>
              ))}
            </section>
          )}
          {custom.length > 0 && (
            <section className="card">
              <h2>Categorias que você criou</h2>
              {custom.map((g) => (
                <details key={g.id} style={{ padding: "6px 0" }}>
                  <summary><CategoryIcon group={g} small /> {g.name}</summary>
                  <ActionForm action={deleteCategory} done="Categoria apagada" style={{ padding: "8px 0" }}>
                    <p className="muted">Ao apagar, o limite e as regras dela somem e as transações voltam à categoria automática.</p>
                    <input type="hidden" name="id" value={g.id} />
                    <button className="danger">Apagar {g.name}</button>
                  </ActionForm>
                </details>
              ))}
            </section>
          )}
        </div>
      )}
    </>
  );
}
