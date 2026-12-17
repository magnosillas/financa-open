import "server-only";
import { bankDates, cardIds, cardNumber, institution, isExpense, isRefund, today, totals, txName } from "./analytics";
import type { Loaded } from "./view";

const day = (t: { date: unknown }) => String(t.date).slice(0, 10);
const addDays = (d: string, n: number) => {
  const x = new Date(`${d}T12:00:00Z`);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};

/**
 * O dia a dia: saldo em contas, quanto saiu hoje e ontem e as últimas compras. Serve a página /hoje e o widget.
 * As mesmas regras do resto do app: sem transferência interna nem pagamento de fatura, estorno abate, parcela futura fica de fora.
 */
export function resumoDoDia({ s, view, cards: names }: Loaded) {
  const cards = cardIds(view);
  const hoje = today();
  const of = (d: string) => view.transactions.filter((t) => day(t) === d);
  const spent = (d: string) => totals(of(d), cards).expense;
  const last = of(hoje)
    .filter((t) => isExpense(t) || isRefund(t, cards))
    .sort((a, b) => String(b.date).localeCompare(String(a.date)) || b.amount - a.amount)
    .map((t) => {
      // De onde saiu: o banco e, se foi no cartão, qual (apelido, ou o final).
      const acc = s.accounts.find((a) => a.id === t.accountId);
      const n = cardNumber(t);
      const where = [acc ? institution(s, acc) : "", acc?.type === "CREDIT" ? (n ? names[n]?.name || `cartão •${n}` : "cartão") : "conta"].filter(Boolean).join(" · ");
      return { id: t.id, name: txName(t), where, amount: t.type === "CREDIT" ? Math.abs(t.amount) : -Math.abs(t.amount) };
    });
  // Saldo: o que está em conta corrente. Conta compartilhada aparece inteira, o banco não separa quem pôs o quê.
  const banks = s.accounts.filter((a) => a.type === "BANK").map((a) => ({ id: a.id, bank: institution(s, a), balance: a.balance ?? 0 }));
  // O dado mais antigo dos bancos: é de quando o saldo e as compras são, na pior das contas.
  const stamps = s.items.map((i) => i.lastUpdatedAt && new Date(i.lastUpdatedAt).getTime()).filter((x): x is number => !!x && !isNaN(x));
  const dataAt = new Date(stamps.length ? Math.min(...stamps) : s.syncedAt).toISOString();
  return {
    date: hoje,
    balance: banks.reduce((x, b) => x + b.balance, 0),
    banks,
    spentToday: spent(hoje),
    spentYesterday: spent(addDays(hoje, -1)),
    last,
    dataAt,
    fresh: bankDates(s),
    syncedAt: s.syncedAt,
  };
}
