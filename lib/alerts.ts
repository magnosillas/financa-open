import { addMonths, byCategory, countedTx, isExpense, monthKey, today } from "./analytics";
import { groupInfo } from "./categories";
import type { TxFilter } from "./links";
import { agenda } from "./agenda";
import { cardBill, duplicateCharges, reconcile } from "./bills";
import { budgetUsage, monthElapsed, paceWarning, type Budgets } from "./budgets";
import { addDays, subscriptions } from "./recurring";
import { ruleKey } from "./rules";
import type { Account, Cards, Snapshot } from "./types";

export type Alert = { id: string; level: "critico" | "atencao" | "info"; text: string; href?: string };
type Format = {
  brl: (n: number) => string;
  text: (v: string | null | undefined) => string;
  card: (last4: string | null, cards: Cards, i: number) => string;
  account: (s: Snapshot, a: Account | undefined) => string;
  link: (f: TxFilter) => string | undefined;
};

const pct = (now: number, avg: number) => (now > avg * 4 ? "muito" : `${((now / avg - 1) * 100).toFixed(0)}%`);

/** Avisos do mês. O id leva o mês: dispensar vale só para ele. */
export function alerts(
  { s, view, cards }: { s: Snapshot; view: Snapshot; cards: Cards },
  budgets: Budgets,
  month: string,
  f: Format,
): Alert[] {
  const out: Alert[] = [];
  const add = (level: Alert["level"], id: string, text: string, href?: string) => out.push({ level, id: `${month}|${id}`, text, href });
  const volta = `/?mes=${month}`;
  const current = month === today().slice(0, 7);
  const before = (m: string) => [-3, -2, -1].map((n) => addMonths(m, n));
  const avg = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;

  if (current) {
    for (const i of s.items) {
      const bank = f.text(s.accounts.find((a) => a.itemId === i.id)?.name ?? i.connector?.name);
      const consent = i.consentExpiresAt ? String(i.consentExpiresAt).slice(0, 10) : null;
      if (i.status === "LOGIN_ERROR" || i.status === "OUTDATED" || i.status === "WAITING_USER_INPUT")
        add("critico", `conexao|${i.id}`, `A conexão com ${bank} parou. Reconecte no MeuPluggy.`);
      else if (i.lastUpdatedAt && String(i.lastUpdatedAt).slice(0, 10) < addDays(today(), -3))
        add("atencao", `parada|${i.id}`, `${bank} não manda dados novos há mais de 3 dias.`);
      if (consent && consent <= addDays(today(), 30))
        add("critico", `consentimento|${i.id}`, `A autorização de ${bank} vence em ${consent.split("-").reverse().join("/")}. Renove no MeuPluggy.`);
    }
    if (s.errors.length) add("atencao", `sync|${s.syncedAt.slice(0, 10)}`, `A última sincronização teve ${s.errors.length} erro(s).`);
  }

  // Avisos antes de vencer: fatura (3 dias), conta fixa/assinatura (2 dias) e empréstimo (5 dias), tudo a partir da agenda.
  if (current)
    for (const e of agenda(s, view, 5)) {
      const left = Math.round((Date.parse(e.date) - Date.parse(today())) / 86400000);
      const when = left <= 0 ? "hoje" : left === 1 ? "amanhã" : `em ${left} dias`;
      const dm = `${e.date.slice(8)}/${e.date.slice(5, 7)}`;
      if (e.kind === "vence" && e.card && left <= 3)
        add("atencao", `vence|${e.card.id}|${e.date}`, `A fatura do ${f.account(s, e.card)} vence ${when} (${dm}): ${f.brl(e.amount)}.`, `/faturas?mes=${e.date.slice(0, 7)}`);
      else if (e.kind === "recorrente" && !e.late && left <= 2)
        add("atencao", `conta|${e.key}|${e.date}`, `${f.text(e.name?.split("|").pop())} deve cobrar ${when} (${dm}): ${f.brl(e.amount)}.`, "/agenda");
      else if (e.kind === "emprestimo")
        add("atencao", `emprestimo|${e.name}|${e.date}`, `${f.text(e.name)} vence ${when} (${dm}): ${f.brl(e.amount)}.`, "/agenda");
    }

  for (const c of s.accounts.filter((a) => a.type === "CREDIT"))
    for (const m of current ? [month, addMonths(month, 1)] : [month]) {
      const b = cardBill(s, c, m);
      const usual = avg(before(m).map((x) => cardBill(s, c, x).spend));
      if (usual > 0 && b.spend > usual * 1.2 && b.spend - usual > 30)
        add("atencao", `fatura|${c.id}|${m}`, `Gasto na fatura de ${m.slice(5)}/${m.slice(0, 4)} do ${f.account(s, c)} está ${pct(b.spend, usual)} acima da média: ${f.brl(b.spend)} contra ${f.brl(usual)}.`, `/faturas?mes=${m}`);
      const rec = reconcile(b);
      if (rec?.alert)
        add("atencao", `confere|${c.id}|${m}`, `A fatura de ${m.slice(5)}/${m.slice(0, 4)} do ${f.account(s, c)} não confere: o banco cobra ${f.brl(b.total)} e as compras somam ${f.brl(b.total - rec.gap)} (diferença de ${f.brl(Math.abs(rec.gap))}).`, `/faturas?mes=${m}`);
      for (const d of duplicateCharges(b.txs).slice(0, 3))
        add("atencao", `duplicada|${c.id}|${d.ids[0]}`, `Possível cobrança duplicada no ${f.account(s, c)}: ${f.text(d.description)}, ${f.brl(Math.abs(d.amount))} ${d.count} vezes em ${d.date.slice(8)}/${d.date.slice(5, 7)}.`, `/faturas?mes=${m}`);
      if (b.status === "parcial")
        add("critico", `parcial|${c.id}|${m}`, `Fatura do ${f.account(s, c)} paga em parte: ${f.brl(b.paid)} de ${f.brl(b.total)}. O resto passa para a próxima.`, `/faturas?mes=${m}`);
    }

  budgetUsage(view, budgets, month).forEach((u, i) => {
    const used = u.spent / u.limit;
    const name = u.kind === "card" ? f.card(u.key, cards, i) : groupInfo(s, u.key).name;
    const link = f.link({ mes: month, [u.kind === "card" ? "cartao" : "cat"]: u.key, volta });
    const pace = current ? paceWarning(u.spent, u.limit, monthElapsed(today())) : null;
    if (pace)
      add("atencao", `ritmo|${u.kind}|${u.key}`, `Orçamento de ${name} no ritmo de estourar: já foram ${(pace.used * 100).toFixed(0)}% (${f.brl(u.spent)} de ${f.brl(u.limit)}) com ${(monthElapsed(today()) * 100).toFixed(0)}% do mês. Nesse ritmo fecha em ${f.brl(pace.projected)}.`, link);
    if (used <= 0.8) return;
    add(used > 1 ? "critico" : "atencao", `orcamento|${u.kind}|${u.key}|${used > 1 ? 100 : 80}`, `Orçamento de ${name} em ${(used * 100).toFixed(0)}%: ${f.brl(u.spent)} de ${f.brl(u.limit)}.`, link);
  });

  const past = before(month).map((m) => new Map(byCategory(view, m).map((c) => [c.id, c.total])));
  for (const c of byCategory(view, month)) {
    const usual = avg(past.map((m) => m.get(c.id) ?? 0));
    if (usual > 0 && c.total > usual * 1.3 && c.total - usual > 30)
      add("atencao", `categoria|${c.id}`, `${c.name} está ${pct(c.total, usual)} acima da média de 3 meses: ${f.brl(c.total)} contra ${f.brl(usual)}.`, f.link({ mes: month, cat: c.id, volta }));
  }

  for (const r of subscriptions(view).filter((x) => monthKey(x.last) === month)) {
    const href = f.link({ todos: "1", q: r.name.split("|").pop(), volta });
    if (r.isNew) add("info", `nova|${r.txIds[0]}`, `Possível assinatura nova: ${f.text(r.name)}, ${f.brl(r.amount)} por mês.`, href);
    if (r.amount > r.previous * 1.05)
      add("atencao", `preco|${r.txIds[0]}`, `${f.text(r.name)} subiu de ${f.brl(r.previous)} para ${f.brl(r.amount)}${r.foreign ? " (cobrança em outra moeda: pode ser o câmbio)" : ""}.`, href);
  }

  const txs = countedTx(view).filter((t) => monthKey(t.date) === month && isExpense(t));
  for (const [key, m] of Object.entries(s.recurring ?? {})) {
    const back = m.status === "cancelada" ? txs.filter((t) => ruleKey(t) === key && String(t.date).slice(0, 10) > m.last) : [];
    if (!back.length) continue;
    const d = back.map((t) => String(t.date).slice(0, 10)).sort().at(-1)!;
    add("critico", `voltou|${key}|${d}`, `${f.text(m.name)} voltou a cobrar em ${d.slice(8)}/${d.slice(5, 7)}, depois que você marcou como cancelada: ${f.brl(back.reduce((x, t) => x + Math.abs(t.amount), 0))}.`, f.link({ mes: month, q: m.name, volta }));
  }
  const sum = (list: typeof txs) => list.reduce((x, t) => x + Math.abs(t.amount), 0);
  const foreign = txs.filter((t) => t.currencyCode && t.currencyCode !== "BRL");
  const iof = txs.filter((t) => /tax on financial/i.test(t.category ?? ""));
  if (foreign.length && iof.length)
    add("info", "iof", `${foreign.length} compra(s) em outra moeda: ${f.brl(sum(foreign))}, mais ${f.brl(sum(iof))} de IOF no mês.`);

  const rank = { critico: 0, atencao: 1, info: 2 };
  return out.sort((a, b) => rank[a.level] - rank[b.level]);
}
