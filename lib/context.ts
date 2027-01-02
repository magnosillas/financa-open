import type { Cards, Snapshot } from "./types";
import { groupOf } from "./categories";
import { billStatus, cardBill } from "./bills";
import { savingsReport } from "./savings";
import { subscriptions } from "./recurring";
import {
  accountLabel,
  addMonths,
  brl,
  byCategory,
  byOwner,
  cardIds,
  institution,
  isFuture,
  isInternal,
  isRefund,
  ME,
  monthKey,
  monthly,
  overview,
  parseMonth,
  savingsBoxes,
  spendingByCard,
  today,
} from "./analytics";

/**
 * Monta um resumo em texto dos dados financeiros para o assistente ler.
 * compact: versão curta para modelos locais pequenos.
 * safe: versão para IA na nuvem. Só totais, categorias e datas: sem lista de transações, sem nomes de
 * estabelecimentos, pessoas ou assinaturas, sem número de conta ou final de cartão.
 */
export function financialContext(
  { s, view, mine, cards: info }: { s: Snapshot; view: Snapshot; mine: boolean; cards: Cards },
  { compact = false, safe = false, tx = true, month = parseMonth(undefined) } = {},
): string {
  const o = overview(s);
  const acc = new Map(s.accounts.map((a) => [a.id, a]));
  const cards = cardIds(s);
  const lines: string[] = [];

  lines.push(`Dados sincronizados em ${s.syncedAt}. Hoje é ${today()}. Mês selecionado na tela: ${month} ("esse mês" nas perguntas é ele).`);
  lines.push(
    `\n# Resumo\nPatrimônio líquido ${brl(o.netWorth)} | saldo em contas ${brl(o.cash)} | investido ${brl(o.invested)} | limite de cartão utilizado, com parcelas futuras ${brl(o.cardDebt)} | empréstimos em aberto ${brl(o.loanDebt)}`,
  );

  lines.push("\n# Contas");
  for (const [n, a] of s.accounts.entries()) {
    const cd = a.creditData;
    lines.push(
      a.type === "CREDIT"
        ? `- ${institution(s, a)} ${safe ? `cartão ${n + 1}` : accountLabel(a)}: limite utilizado ${brl(a.balance)} (não é a fatura), limite ${cd?.creditLimit != null ? brl(cd.creditLimit) : "?"}, disponível ${cd?.availableCreditLimit != null ? brl(cd.availableCreditLimit) : "?"}`
        : `- ${institution(s, a)} conta ${safe ? n + 1 : a.number}: saldo ${brl(a.balance)}`,
    );
    if (a.type !== "CREDIT") continue;
    for (const n of compact ? [-1, 0, 1] : [-5, -4, -3, -2, -1, 0, 1, 2, 3]) {
      const b = cardBill(s, a, addMonths(month, n));
      if (b.official || b.txs.length) lines.push(`  - fatura que vence em ${b.month} (${b.due ?? "?"}): a pagar ${brl(b.total)}, gasto nela ${brl(b.spend)}, ${billStatus(b.status)}${b.prepaid > 0.01 ? `, já descontado ${brl(b.prepaid)} pago adiantado` : ""}${!safe && byOwner(b.txs, info).length > 1 ? `; compras por pessoa: ${byOwner(b.txs, info).map((x) => `${x.owner} ${brl(x.total)}`).join(", ")}` : ""}`);
    }
  }

  lines.push("\n# Investimentos");
  for (const b of savingsBoxes(s)) lines.push(`- Cofrinho ${safe ? "" : b.name + " "}(${b.bank}): ${brl(b.amount)}`);
  for (const i of s.investments) {
    if (!i.balance) continue;
    lines.push(`- ${safe ? "Investimento" : i.name} (${i.type}${i.subtype ? "/" + i.subtype : ""}): saldo ${brl(i.balance ?? 0)}${i.amountProfit != null ? `, rendimento ${brl(i.amountProfit)}` : ""}`);
  }

  lines.push("\n# Empréstimos");
  for (const l of s.loans) {
    lines.push(
      `- ${l.productName}: contratado ${l.contractAmount != null ? brl(l.contractAmount) : "?"} em ${String(l.contractDate ?? "?").slice(0, 10)}, saldo devedor ${l.payments?.contractOutstandingBalance != null ? brl(l.payments?.contractOutstandingBalance) : "?"}, parcelas pagas ${l.installments?.paidInstallments ?? "?"}/${l.installments?.totalNumberOfInstallments ?? "?"}`,
    );
  }

  lines.push("\n# Entradas e saídas por mês (estornos do cartão abatidos das saídas; sem transferências internas e pagamento de fatura; " + (mine ? "só os gastos do próprio usuário" : "gastos de todas as pessoas") + ")");
  for (const m of monthly(view, compact ? 3 : 12, month)) {
    lines.push(`- ${m.month}: entradas ${brl(m.income)}, saídas ${brl(m.expense)}`);
    const cats = byCategory(view, m.month).slice(0, 10);
    if (cats.length) lines.push(`  gastos por categoria: ${cats.map((c) => `${c.name} ${brl(c.total)}`).join("; ")}`);
  }

  // Sem ferramentas, a conta do que foi guardado precisa vir pronta aqui.
  if (tx || safe) lines.push(`\n# Guardado por mês\n${savingsReport(view, { months: compact ? 4 : 12, until: month, names: !safe })}`);

  // Com ferramentas (tx=false), gasto por cartão vem de buscar_transacoes: o resumo inicial fica menor.
  if (tx) lines.push(`\n# Gastos por cartão em ${month}`);
  let i0 = 0;
  if (tx) for (const c of spendingByCard(view, month)) lines.push(safe ? `- Cartão ${(i0++) + 1}: ${brl(c.total)}` : `- ${(c.last4 && info[c.last4]?.name) || "Cartão"} final ${c.last4 ?? "?"}: ${brl(c.total)}`);

  if (!safe) for (const o of byOwner(spendingByCard(s, month).flatMap((c) => c.txs), info)) if (o.owner !== ME) lines.push(`- Gastos de ${o.owner} nos cartões do usuário em ${month}: ${brl(o.total)} (${mine ? "fora" : "já dentro"} dos totais de gastos)`);

  if (safe) return lines.join("\n") + "\n\n(Por privacidade, esta versão não inclui a lista de transações nem nomes de estabelecimentos.)";

  lines.push("\n# Gastos recorrentes detectados");
  for (const r of subscriptions(view).slice(0, tx ? 20 : 8)) lines.push(`- ${r.name}: ${brl(r.amount)}/mês (última cobrança ${r.last}, próxima perto de ${r.next})`);

  if (!tx) return lines.join("\n") + "\n\n(A lista de transações não vem aqui: use as ferramentas buscar_transacoes, resumo_do_mes, faturas e guardado_por_mes para consultar o que a pergunta precisa.)";

  const since = new Date();
  const days = compact ? 30 : 120;
  since.setDate(since.getDate() - days);
  const sinceKey = since.toISOString().slice(0, 10);
  const isCurrent = month === today().slice(0, 7);
  const inPeriod = view.transactions
    .filter((t) => (isCurrent ? String(t.date).slice(0, 10) >= sinceKey && !(compact && isFuture(t)) : monthKey(t.date) === month))
    .sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const recent = compact ? inPeriod.slice(-60) : inPeriod;
  lines.push(`\n# Transações ${isCurrent ? `dos últimos ${days} dias` : `de ${month}`} (${recent.length < inPeriod.length ? `as ${recent.length} mais recentes de ${inPeriod.length}` : recent.length})\ndata | descrição | categoria | conta | valor | flags`);
  for (const t of recent) {
    const cc = t.creditCardMetadata;
    const flags = [
      t.status === "PENDING" ? "pendente" : "",
      isInternal(t) ? "interna" : "",
      isRefund(t, cards) ? "estorno" : "",
      cc?.totalInstallments && cc.totalInstallments > 1 ? `parcela ${cc.installmentNumber}/${cc.totalInstallments}` : "",
    ]
      .filter(Boolean)
      .join(",");
    lines.push(
      `${String(t.date).slice(0, 10)} | ${t.merchant?.name || t.description} | ${groupOf(s, t).name} | ${accountLabel(acc.get(t.accountId))} | ${t.type === "CREDIT" ? "+" : "-"}${Math.abs(t.amount).toFixed(2)} | ${flags}`,
    );
  }

  const older = view.transactions.filter((t) => String(t.date).slice(0, 10) < sinceKey).length;
  if (older && !compact && isCurrent) lines.push(`\n(${older} transações mais antigas estão resumidas apenas nos totais mensais acima; meses: ${[...new Set(view.transactions.map((t) => monthKey(t.date)))].sort().join(", ")})`);

  return lines.join("\n");
}
