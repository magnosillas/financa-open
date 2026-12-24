import { addMonths, today } from "./analytics";
import { cardBill } from "./bills";
import { addDays, isInstallment, plusMonths, subscriptions } from "./recurring";
import type { Account, Snapshot, Transaction } from "./types";

export type AgendaEvent = {
  date: string;
  kind: "fecha" | "vence" | "recorrente" | "emprestimo";
  amount: number;
  card?: Account;
  name?: string;
  /** Do recorrente, para marcar como cancelado. */
  key?: string;
  /** A fatura ainda pode mudar até fechar. */
  open?: boolean;
  late?: boolean;
  installments?: Transaction[];
};

/** Próximos dias: faturas (inteiras), recorrentes conforme o botão de escopo e empréstimos em aberto. */
export function agenda(s: Snapshot, view: Snapshot, days = 60): AgendaEvent[] {
  const from = today();
  const to = addDays(from, days);
  const inRange = (d: string | null): d is string => !!d && d >= from && d <= to;
  const out: AgendaEvent[] = [];

  for (const card of s.accounts.filter((a) => a.type === "CREDIT"))
    for (const n of [0, 1, 2, 3]) {
      const b = cardBill(s, card, addMonths(from.slice(0, 7), n));
      if (b.total < 0.01) continue;
      const base = { card, amount: b.total, open: !b.official && b.status !== "fechada" };
      if (inRange(b.close)) out.push({ ...base, date: b.close, kind: "fecha" });
      if (inRange(b.due) && b.status !== "paga" && b.status !== "adiantada")
        // Paga em parte: falta só o resto.
        out.push({ ...base, amount: b.status === "parcial" ? b.total - b.paid : b.total, date: b.due, kind: "vence", installments: b.txs.filter((t) => t.type === "DEBIT" && isInstallment(t)) });
    }

  for (const r of subscriptions(view))
    for (let n = 1; ; n++) {
      const d = plusMonths(r.last, n);
      if (d > to) break;
      out.push({ date: d < from ? from : d, kind: "recorrente", name: r.name, key: r.key, amount: r.amount, late: d < from });
    }

  // A Pluggy só informa o fim do contrato, não a data de cada parcela.
  for (const l of s.loans ?? []) {
    const owed = l.payments?.contractOutstandingBalance ?? 0;
    const due = l.dueDate ? String(l.dueDate).slice(0, 10) : null;
    if (owed > 0 && inRange(due)) out.push({ date: due, kind: "emprestimo", name: l.productName, amount: owed });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}
