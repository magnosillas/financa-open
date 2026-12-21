import { cardIds, cardNumber, isInternal, isRefund, ME, ownerOfCard, txName } from "./analytics";
import { linkPurchases, near, sameSeries } from "./installments";
import { learn, ruleKey } from "./rules";
import type { Cards, Snapshot, Transaction } from "./types";

/** O que o usuário disse: por transação e por loja. match é um ruleKey ou o começo dele. */
export type Owners = { overrides: Record<string, string>; rules: { match: string; name: string; owner: string }[] };

const DAY = 86400000;
const part = (t: Transaction) => ((t.creditCardMetadata?.totalInstallments ?? 1) > 1 ? ` ${t.creditCardMetadata!.installmentNumber}/${t.creditCardMetadata!.totalInstallments}` : "");

/**
 * Decide na memória o cartão e o dono de cada lançamento de cartão, e guarda o porquê. Nesta ordem:
 * o que o usuário marcou na compra; o cartão, que todas as parcelas, o IOF e o estorno herdam da compra; a loja com
 * dono fixo, cadastrada pelo usuário; pagamento feito dentro do app do banco, que é do titular. Sem nada disso fica
 * a definir: o que se aprende das outras compras na loja é só sugestão, o usuário confirma.
 *
 * Sem saber o cartão, o banco manda o número principal da conta. Compra com cartão sempre traz o ramo da loja
 * (payeeMCC): número principal sem ele quer dizer "não informado".
 */
export function assignOwners(s: Pick<Snapshot, "accounts" | "transactions">, { overrides, rules }: Owners, cards: Cards = {}): void {
  const main = new Map(s.accounts.map((a) => [a.id, a.number?.slice(-4)]));
  const real = (t: Transaction) => (cardNumber(t) !== main.get(t.accountId) || t.creditCardMetadata?.payeeMCC ? cardNumber(t) : null);
  const credit = cardIds(s as Snapshot);
  const ruleFor = (t: Transaction) => {
    const k = ruleKey(t);
    return rules.filter((r) => k === r.match || k.startsWith(r.match + " ")).sort((a, b) => b.match.length - a.match.length)[0];
  };
  const set = (t: Transaction, owner: string, why: string) => {
    t.owner = owner;
    t.ownerWhy = why;
  };

  for (const t of s.transactions) {
    if (credit.has(t.accountId)) continue;
    const owner = overrides[t.id] ?? ruleFor(t)?.owner;
    if (owner) set(t, owner, overrides[t.id] ? "você marcou" : "regra da loja");
  }

  const byDate = s.transactions.filter((t) => credit.has(t.accountId)).sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const groups = linkPurchases(byDate);
  const buys = byDate.filter((t) => t.type === "DEBIT" && !isInternal(t));
  const series = buys.filter((t) => (t.creditCardMetadata?.totalInstallments ?? 1) > 1 && t.creditCardMetadata?.installmentNumber);

  // 1. Cartão: o próprio, ou o de outro lançamento da mesma compra.
  const cardFrom = new Map<Transaction, Transaction>();
  for (const t of byDate) if (!real(t)) {
    const from = groups.get(t)!.find(real);
    if (from) cardFrom.set(t, from);
  }
  for (const t of byDate) if (t.creditCardMetadata && !real(t)) t.creditCardMetadata.cardNumber = cardFrom.has(t) ? cardFrom.get(t)!.creditCardMetadata!.cardNumber : undefined;

  // 2. Dono pelo que se sabe da própria compra.
  const examples: { key: string; value: string }[] = [];
  const seen = new Set<Transaction[]>();
  for (const t of byDate) {
    if (isInternal(t)) continue;
    const g = groups.get(t)!;
    const marked = overrides[t.id] ? t : g.find((x) => overrides[x.id]);
    const rule = ruleFor(g.find((x) => x.type === "DEBIT" && ruleFor(x)) ?? t);
    const card = cardNumber(t);
    const from = cardFrom.get(t);
    let owner: string | undefined;
    if (marked) set(t, (owner = overrides[marked.id]), marked === t ? "você marcou" : `você marcou em ${txName(marked)}${part(marked)}`);
    else if (card) {
      owner = ownerOfCard(card, cards);
      t.ownerWhy = from ? `cartão •${card}, o mesmo de ${txName(from)}${part(from)}` : `usa o cartão •${card}`;
    } else if (rule) set(t, rule.owner, `sua regra para ${rule.name}`);
    else if (g.some((x) => x.inApp)) set(t, (owner = ME), "pago dentro do app do banco, que é seu");
    // Cada compra é um exemplo, não cada parcela. Regra de loja não serve de exemplo.
    if (owner && t.type === "DEBIT" && !seen.has(g)) {
      seen.add(g);
      examples.push({ key: ruleKey(t), value: owner });
    }
  }

  const open = (t: Transaction) => !t.ownerWhy && !isInternal(t);

  // 3. Estorno e IOF sem código da compra: procura a compra.
  for (const t of byDate) {
    if (!open(t)) continue;
    const from = isRefund(t, credit) ? (early(t) ? anticipated(t, series) : refunded(t, buys, series)) : iofName(t) !== null ? taxed(t, buys) : undefined;
    if (!from) continue;
    if (t.creditCardMetadata && from.creditCardMetadata) t.creditCardMetadata.cardNumber = from.creditCardMetadata.cardNumber;
    if (from.owner) t.owner = from.owner;
    if (from.ownerWhy) t.ownerWhy = `acompanha ${txName(from)}${part(from)}`;
  }

  // 4. O que sobrou fica a definir, com a sugestão das outras compras na mesma loja.
  const learned = learn(examples);
  for (const t of byDate) if (open(t)) {
    const l = t.type === "DEBIT" && iofName(t) === null ? learned.get(ruleKey(t)) : undefined;
    if (l) t.ownerHint = { owner: l.value, why: `${l.hits} de ${l.total} compras nessa loja` };
    t.ownerWhy = `a definir, porque o banco não informou o cartão${l ? `. Sugestão: ${l.value}, por ${l.hits} de ${l.total} compras nessa loja` : ""}`;
    t.ownerOpen = true;
  }
}

const only = (found: Transaction[]) => (new Set(found.map((x) => `${cardNumber(x)}|${x.owner ?? ""}`)).size === 1 ? found[found.length - 1] : undefined);

/** Nome entre aspas em 'IOF de "Loja"'; vazio se for IOF sem nome; null se não for IOF. */
const iofName = (t: Transaction) => (/^iof\b/i.test(t.description) ? (/"(.+)"/.exec(t.description)?.[1].toLowerCase() ?? "") : null);

/** A compra internacional que gerou o IOF, só quando não há dúvida do cartão e do dono. */
function taxed(t: Transaction, buys: Transaction[]): Transaction | undefined {
  const name = iofName(t);
  const at = Date.parse(String(t.date));
  return only(buys.filter((x) => x.accountId === t.accountId && x !== t && iofName(x) === null && Math.abs(Date.parse(String(x.date)) - at) <= 3 * DAY &&
    (name ? x.description.toLowerCase().includes(name) : x.currencyCode !== "BRL")));
}

/** Crédito de desconto por pagar parcelas antes do prazo ("Desconto Antecipação"). */
const early = (t: Transaction) => /antecipa/i.test(t.description ?? "");

/** A compra parcelada cujas parcelas foram antecipadas: tem parcela lançada em até 3 dias do desconto, e só vale sem dúvida de cartão e dono. */
function anticipated(t: Transaction, series: Transaction[]): Transaction | undefined {
  const at = Date.parse(String(t.date));
  return only(series.filter((x) => x.accountId === t.accountId && Math.abs(Date.parse(String(x.date)) - at) <= 3 * DAY));
}

/** A compra estornada, só quando não há dúvida de qual cartão e dono são. */
function refunded(t: Transaction, buys: Transaction[], series: Transaction[]): Transaction | undefined {
  const value = Math.abs(t.amount);
  const name = /de "(.+)"/.exec(t.description)?.[1].toLowerCase();
  const at = Date.parse(String(t.date));
  const ok = (x: Transaction) =>
    x.accountId === t.accountId && Date.parse(String(x.date)) <= at && Date.parse(String(x.date)) >= at - 60 * DAY && (!name || x.description.toLowerCase().includes(name));
  const before = buys.filter(ok);
  // Estorno de compra parcelada: a soma das parcelas já lançadas ou a compra inteira.
  const whole = series.filter(ok).filter((x) => {
    const paid = before.filter((y) => (y.creditCardMetadata?.totalInstallments ?? 1) > 1 && sameSeries(x, y));
    return (paid.length > 1 && near(paid.reduce((n, y) => n + y.amount, 0), value, 0.02)) || near(x.amount * x.creditCardMetadata!.totalInstallments!, value, 0.05);
  });
  for (const found of [before.filter((x) => near(x.amount, value, 0.005)), whole, name ? before : []]) if (found.length) return only(found);
}
