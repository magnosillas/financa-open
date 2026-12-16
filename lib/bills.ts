import type { Account, Snapshot, Transaction } from "./types";
import { addMonths, isInternal, monthKey, today } from "./analytics";

const day = (d: unknown) => String(d).slice(0, 10);
const sum = (txs: Transaction[]) => txs.reduce((x, t) => x + t.amount, 0);

// A fatura segue a categoria do banco: trocar a categoria de um pagamento não pode mudar o total.
const bankView = (t: Transaction): Transaction =>
  t.bankCategory === undefined ? t : { ...t, category: t.bankCategory, bankCategory: undefined };
const isPayment = (t: Transaction) => t.type === "CREDIT" && isInternal(bankView(t));
const CHARGE_RE = /tax on financial|interest|late payment|fees/i;

/** Mês de vencimento da fatura em que a transação entra. */
export function billMonth(s: Snapshot, t: Transaction): string | null {
  const meta = t.creditCardMetadata;
  const bills = s.bills[t.accountId] ?? [];
  if (isPayment(t)) {
    // O billId de um pagamento é a fatura que ele quita; aqui interessa a fatura em cujo período
    // ele caiu, que é onde o banco mostra o abatimento.
    if (meta?.billForecastDate) return meta.billForecastDate.slice(0, 7);
    const next = bills
      .filter((b) => b.billClosingDate && day(b.billClosingDate) >= day(t.date))
      .sort((a, b) => day(a.dueDate).localeCompare(day(b.dueDate)))[0];
    if (next) return monthKey(next.dueDate);
    const last = bills.map((b) => monthKey(b.dueDate)).sort().at(-1);
    return last ? addMonths(last, 1) : null;
  }
  const bill = bills.find((b) => b.id === meta?.billId);
  return bill ? monthKey(bill.dueDate) : (meta?.billForecastDate?.slice(0, 7) ?? null);
}

export type BillStatus = "paga" | "adiantada" | "parcial" | "fechada" | "aberta" | "futura";

export const billStatus = (s: BillStatus) => (s === "parcial" ? "paga em parte" : s === "adiantada" ? "paga adiantada" : s);

/**
 * Fatura de um cartão pelo mês de vencimento, com a mesma conta do banco:
 * spend = o que foi gasto nela (compras + encargos − estornos); é o que vale para comparar meses, porque
 * pagar adiantado zera o total.
 * total = fatura anterior − pagamentos + compras + encargos − estornos.
 * Não usa account.balance: aquilo é o limite utilizado, que inclui parcelas futuras.
 */
export function cardBill(s: Snapshot, card: Account, month: string) {
  const bills = [...(s.bills[card.id] ?? [])].sort((a, b) => day(a.dueDate).localeCompare(day(b.dueDate)));
  const cardTx = s.transactions.filter((t) => t.accountId === card.id && billMonth(s, t) === month);
  const txs = cardTx
    .filter((t) => !isPayment(t))
    .sort((a, b) => day(b.date).localeCompare(day(a.date)));
  const prev = bills.find((b) => monthKey(b.dueDate) === addMonths(month, -1));
  const previous = prev?.totalAmount ?? 0;
  const payments = -sum(cardTx.filter(isPayment));
  const debits = txs.filter((t) => t.type === "DEBIT");
  const charges = sum(debits.filter((t) => CHARGE_RE.test(bankView(t).category ?? "")));
  const summary = { previous, payments, purchases: sum(debits) - charges, charges, credits: -sum(txs.filter((t) => t.type === "CREDIT")) };
  const net = sum(txs);
  const prepaid = prev ? Math.max(0, payments - previous) : 0;

  const bill = bills.find((b) => monthKey(b.dueDate) === month);
  if (bill) {
    const total = bill.totalAmount;
    const paid = bill.payments.reduce((x, p) => x + p.amount, 0);
    // 1% de folga: o banco às vezes dá centavos de desconto na quitação.
    const status: BillStatus = paid >= total * 0.99 ? (prepaid > total ? "adiantada" : "paga") : paid > 0 ? "parcial" : "fechada";
    return {
      month, txs, summary, spend: net, total, paid, status, prepaid,
      official: true,
      previousOnTime: false,
      /** Quanto a lista difere do total do banco (histórico incompleto, por exemplo). */
      gap: total - (previous - payments + net),
      minimum: bill.minimumPaymentAmount,
      close: bill.billClosingDate ? day(bill.billClosingDate) : null,
      due: day(bill.dueDate),
    };
  }

  // Sem fatura do banco ainda: faz a conta. A anterior só vira saldo devedor depois de vencer.
  let carried = previous - payments;
  const previousOnTime = !!prev && carried > 0 && today() <= day(prev.dueDate);
  if (previousOnTime) carried = 0;
  const total = Math.max(0, carried + net);

  // Datas previstas: menor dia recente (fim de semana só empurra pra frente).
  const recent = bills.slice(-6);
  const usualDay = (ds: unknown[]) => ds.map((d) => day(d).slice(8)).sort()[0];
  const last = recent.at(-1);
  const due = last ? `${month}-${usualDay(recent.map((b) => b.dueDate))}` : null;
  const closes = recent.flatMap((b) => (b.billClosingDate ? [b.billClosingDate] : []));
  const closesSameMonth = !!last?.billClosingDate && monthKey(last.billClosingDate) === monthKey(last.dueDate);
  const close = closes.length ? `${closesSameMonth ? month : addMonths(month, -1)}-${usualDay(closes)}` : null;

  const closed = !!close && today() > close;
  const status: BillStatus = prepaid > 0.01 && net > 0 && total < 0.01 ? "adiantada" : closed
    ? net > 0 && total < 0.01 ? "paga" : "fechada"
    : isOpen(month, close) ? "aberta" : "futura";
  return { month, txs, summary, spend: net, total, paid: prepaid, status, official: false, prepaid, gap: 0, previousOnTime, minimum: null, close, due };
}

/** Aberta = o fechamento anterior já passou e este ainda não. */
function isOpen(month: string, close: string | null): boolean {
  if (!close) return month === today().slice(0, 7);
  const prevClose = `${addMonths(close.slice(0, 7), -1)}-${close.slice(8)}`;
  return today() > prevClose && today() <= close;
}
