import "server-only";
import { bankDates, brl, cardIds, cardNumber, institution, isExpense, isRefund, today, totals, txName } from "./analytics";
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
  const mapTx = (t: (typeof view.transactions)[number]) => {
    // De onde saiu: o banco e, se foi no cartão, qual (apelido, ou o final).
    const acc = s.accounts.find((a) => a.id === t.accountId);
    const n = cardNumber(t);
    const where = [acc ? institution(s, acc) : "", acc?.type === "CREDIT" ? (n ? names[n]?.name || `cartão •${n}` : "cartão") : "conta"].filter(Boolean).join(" · ");
    return { id: t.id, day: day(t), name: txName(t), where, amount: t.type === "CREDIT" ? Math.abs(t.amount) : -Math.abs(t.amount) };
  };
  const byNewest = (a: (typeof view.transactions)[number], b: (typeof view.transactions)[number]) => String(b.date).localeCompare(String(a.date)) || b.amount - a.amount;
  const counted = (t: (typeof view.transactions)[number]) => isExpense(t) || isRefund(t, cards);
  const last = of(hoje).filter(counted).sort(byNewest).map(mapTx);
  // As últimas de qualquer dia (até hoje), para o widget não ficar vazio quando o dia ainda não teve compras.
  const recent = view.transactions.filter((t) => day(t) <= hoje && counted(t)).sort(byNewest).slice(0, 12).map(mapTx);
  // Saldo: o que está em conta corrente. Conta compartilhada aparece inteira, o banco não separa quem pôs o quê.
  const banks = s.accounts.filter((a) => a.type === "BANK").map((a) => {
    const at = s.items.find((i) => i.id === a.itemId)?.lastUpdatedAt;
    return { id: a.id, bank: institution(s, a), balance: a.balance ?? 0, at: at ? new Date(at).toISOString() : null };
  });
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
    recent,
    dataAt,
    fresh: bankDates(s),
    syncedAt: s.syncedAt,
  };
}

/**
 * O que o widget do Android desenha, na ordem: o servidor decide as seções, os textos e os tons, o app só desenha
 * e corta o que não cabe na altura. Mudar o widget é mudar esta função e publicar o site.
 * tone: "neg" (vermelho), "pos" (verde), "muted" (apagado); sem tone, texto normal.
 */
export type Block =
  | { kind: "label"; text: string; aside?: string }
  | { kind: "hero"; text: string; size: "l" | "m"; tone?: string }
  | { kind: "row"; title: string; note?: string; sub?: string; value: string; tone?: string };

const tz = () => process.env.APP_TZ || "America/Sao_Paulo";
const stamp = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: tz(), day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).replace(",", "");
const dayLabel = (d: string, hoje: string) => (d === hoje ? "Hoje" : d === addDays(hoje, -1) ? "Ontem" : `${d.slice(8, 10)}/${d.slice(5, 7)}`);

export function widgetBlocks(r: ReturnType<typeof resumoDoDia>): Block[] {
  const money = (n: number) => brl(Math.abs(n));
  return [
    { kind: "label", text: "SALDO NAS CONTAS" },
    { kind: "hero", text: brl(r.balance), size: "l" },
    ...r.banks.map((b): Block => ({ kind: "row", title: b.bank, note: b.at ? stamp(b.at) : undefined, value: brl(b.balance) })),
    { kind: "label", text: "GASTOU HOJE", aside: `ontem ${brl(r.spentYesterday)}` },
    { kind: "hero", text: brl(r.spentToday), size: "m", tone: r.spentToday > 0 ? "neg" : undefined },
    ...(r.recent.length ? [{ kind: "label", text: "ÚLTIMAS COMPRAS" } as Block] : []),
    ...r.recent.map((t): Block => ({
      kind: "row", title: t.name, sub: `${dayLabel(t.day, r.date)} · ${t.where}`,
      value: `${t.amount > 0 ? "+" : ""}${money(t.amount)}`, tone: t.amount > 0 ? "pos" : "neg",
    })),
  ];
}
