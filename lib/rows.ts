import "server-only";
import { cardIds, cardNumber, categoryLabel, isFuture, isInternal, isRefund, ownerOf, txName } from "./analytics";
import { groupOf, type Group } from "./categories";
import { purchaseOf } from "./installments";
import { privacy } from "./privacy";
import { ruleKey } from "./rules";
import type { Transaction } from "./types";
import type { Loaded } from "./view";

/** Linha pronta para o navegador: textos já formatados e mascarados. */
export type Row = {
  id: string; day: string; date: string; title: string; raw: string; group: Group; detail: string;
  /** noCard: compra de cartão em que o banco não disse qual. */
  card: string; noCard: boolean; account: string; installment: string; tags: string[]; amount: string;
  credit: boolean; internal: boolean; future: boolean; changed: boolean; similar: number; onCard: boolean; owner: string;
  /** Por que o dono e a categoria são estes; vazio no modo demonstração. */
  ownerWhy: string; groupWhy: string; memo: string;
  /** Só nas parceladas: a compra inteira. */
  purchase: { total: string; exact: boolean; date: string; launched: string; left: string } | null;
};

export async function makeRows({ s, cards }: Loaded, txs: Transaction[]): Promise<Row[]> {
  const p = await privacy();
  const credit = cardIds(s);
  const numbers = [...new Set(s.transactions.map(cardNumber))].sort();
  const similar = new Map<string, number>();
  for (const t of s.transactions) similar.set(ruleKey(t), (similar.get(ruleKey(t)) ?? 0) + 1);

  return txs.map((t) => {
    const n = cardNumber(t);
    const cc = t.creditCardMetadata;
    const buy = purchaseOf(t, s.transactions);
    const missing = buy ? buy.count - buy.launched : 0;
    const noCard = !n && credit.has(t.accountId) && !isInternal(t);
    const day = String(t.date).slice(0, 10);
    return {
      id: t.id,
      day,
      date: day.split("-").reverse().join("/"),
      title: p.text(txName(t)),
      raw: p.text(t.description),
      group: groupOf(s, t),
      detail: categoryLabel({ category: t.bankCategory === undefined ? t.category : (t.bankCategory ?? undefined) } as Transaction),
      card: n || noCard ? p.card(n, cards, numbers.indexOf(n)) : "",
      noCard,
      account: p.account(s, s.accounts.find((a) => a.id === t.accountId)),
      installment: cc?.totalInstallments && cc.totalInstallments > 1 ? `${cc.installmentNumber}/${cc.totalInstallments}` : "",
      tags: [t.ownerOpen && t.type === "DEBIT" && "dono a definir", t.status === "PENDING" && "pendente", isRefund(t, credit) && "estorno", t.unpairedWhy && "entrada sem par"].filter((x): x is string => !!x),
      amount: `${t.type === "CREDIT" ? "+" : "−"}${p.brl(Math.abs(t.amount))}`,
      credit: t.type === "CREDIT",
      internal: isInternal(t),
      future: isFuture(t),
      changed: t.bankCategory !== undefined && !t.learned,
      similar: similar.get(ruleKey(t)) ?? 1,
      onCard: !!n,
      owner: p.text(ownerOf(t, cards)),
      ownerWhy: p.hidden ? "" : (t.ownerWhy ?? ""),
      groupWhy: p.hidden ? "" : (t.groupWhy ?? ""),
      memo: p.hidden ? "" : (t.memo ?? ""),
      purchase: buy && {
        total: p.brl(buy.total),
        exact: buy.exact,
        date: buy.date?.split("-").reverse().join("/") ?? "",
        launched: `${buy.launched} de ${buy.count}`,
        left: missing ? `${p.brl(buy.left)} (${missing} ${missing === 1 ? "parcela" : "parcelas"})` : "nada",
      },
    };
  });
}
