import banks from "./banks.json" with { type: "json" };
import { ruleKey } from "./rules";
import type { Account, Snapshot, Transaction } from "./types";

/** id: o FITID. No cartão o banco repete o mesmo na compra, nas parcelas, no IOF e no estorno dela. */
export type OfxTx = { id: string; date: string; amount: number; memo: string };
export type Statement = { account: string; accountId?: string; start: string; end: string; balance: number | null; txs: OfxTx[] };

const iso = (v: string) => `${v.slice(0, 4)}-${v.slice(4, 6)}-${v.slice(6, 8)}`;
const DATE = /^\d{8}/;

/** Lê um arquivo OFX, de cartão ou de conta. Aceita as tags sem fechamento do formato antigo. */
export function parseOfx(text: string): Statement {
  const tag = (block: string, name: string) =>
    (new RegExp(`<${name}>([^<\\r\\n]*)`, "i").exec(block)?.[1] ?? "").trim().replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
  const [head, ...blocks] = text.split(/<STMTTRN>/i);
  const start = tag(head, "DTSTART"), end = tag(head, "DTEND");
  if (!/<OFX>/i.test(text) || !DATE.test(start) || !DATE.test(end)) throw new Error("Este arquivo não é um extrato OFX.");
  const txs = blocks.map((b) => {
    const t = { id: tag(b, "FITID"), date: iso(tag(b, "DTPOSTED")), amount: Number(tag(b, "TRNAMT").replace(",", ".")), memo: tag(b, "MEMO") || tag(b, "NAME") };
    if (!t.id || !DATE.test(tag(b, "DTPOSTED")) || !Number.isFinite(t.amount)) throw new Error("O extrato tem um lançamento que não consegui ler.");
    return t;
  });
  const balance = tag(text, "BALAMT");
  return { account: tag(head, "ACCTID"), start: iso(start), end: iso(end), balance: balance ? Number(balance.replace(",", ".")) : null, txs };
}

/** Como o extrato marca o que foi pago dentro do app do banco. */
const IN_APP = new RegExp(` - (${banks.flatMap((b) => b.inApp ?? []).join("|")})$`, "i");

/** "Loja - NuPay - Parcela 2/3" vira { name: "Loja", n: 2, total: 3, inApp: true }. */
export function readMemo(memo: string) {
  const part = / - (?:parcela )?(\d+)\/(\d+)$/i.exec(memo);
  const rest = part ? memo.slice(0, part.index) : memo;
  const name = rest.replace(IN_APP, "");
  return { name, n: part ? Number(part[1]) : undefined, total: part ? Number(part[2]) : undefined, inApp: name !== rest };
}

const days = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 86400000;
const tokens = (name: string) => new Set(ruleKey({ description: name.replace(/ \d+\/\d+$/, "") }).split(" "));
/** Metade das palavras do nome mais curto em comum: o banco corta e abrevia os nomes. */
function similar(a: string, b: string): boolean {
  const x = tokens(a), y = tokens(b);
  return [...x].filter((w) => y.has(w)).length / Math.min(x.size, y.size) >= 0.5;
}

/** Casa cada lançamento do extrato com a transação da Pluggy que é a mesma; cada uma só casa uma vez. */
function match(account: Account, list: OfxTx[], txs: Transaction[]): Map<OfxTx, Transaction> {
  const sign = account.type === "CREDIT" ? -1 : 1;
  const pool = txs.filter((t) => t.accountId === account.id);
  const pairs: { o: OfxTx; t: Transaction; cost: number }[] = [];
  for (const o of list) {
    const memo = readMemo(o.memo);
    for (const t of pool) {
      if (Math.abs(t.amount - sign * o.amount) > 0.011) continue;
      const cc = t.creditCardMetadata;
      const parts = (cc?.totalInstallments ?? 1) > 1 && !!memo.total;
      if (parts && (cc!.installmentNumber !== memo.n || cc!.totalInstallments !== memo.total)) continue;
      const d = days(o.date, String(t.date).slice(0, 10));
      const same = similar(memo.name, t.description);
      // Nome igual aguenta mais atraso entre a compra e o lançamento; parcela é identificada pelo número.
      if (d > (same ? (parts ? 31 : 10) : 3)) continue;
      pairs.push({ o, t, cost: d + (same ? 0 : 100) });
    }
  }
  const found = new Map<OfxTx, Transaction>();
  const used = new Set<Transaction>();
  for (const { o, t } of pairs.sort((a, b) => a.cost - b.cost)) {
    if (found.has(o) || used.has(t)) continue;
    found.set(o, t);
    used.add(t);
  }
  // Compras iguais em dias seguidos: se uma sobrou, troca os pares para caber todas, em vez de duplicar.
  const owner = new Map([...found].map(([o, t]) => [t, o]));
  const options = new Map<OfxTx, Transaction[]>();
  for (const { o, t } of pairs) options.set(o, [...(options.get(o) ?? []), t]);
  const place = (o: OfxTx, tried: Set<Transaction>): boolean => {
    for (const t of options.get(o) ?? []) {
      if (tried.has(t)) continue;
      tried.add(t);
      const other = owner.get(t);
      if (other && !place(other, tried)) continue;
      found.set(o, t);
      owner.set(t, o);
      return true;
    }
    return false;
  };
  for (const o of list) if (!found.has(o)) place(o, new Set());
  return found;
}

/** Acha a conta de cada extrato: a que reconhece mais da metade dos lançamentos, somando os extratos da mesma conta. */
export function setAccounts(s: Pick<Snapshot, "accounts" | "transactions">, statements: Statement[]): void {
  for (const number of new Set(statements.map((x) => x.account))) {
    const same = statements.filter((x) => x.account === number);
    const list = same.flatMap((x) => x.txs);
    const best = s.accounts.map((a) => ({ id: a.id, hits: match(a, list, s.transactions).size })).sort((a, b) => b.hits - a.hits)[0];
    if (best && best.hits > list.length / 2) for (const x of same) x.accountId = best.id;
  }
}

/**
 * Junta os extratos na memória. O que a Pluggy já tem só ganha o código da compra; entra como transação nova
 * apenas o que ela não tem (em geral, o que é de antes do período dela).
 */
export function mergeStatements(s: Pick<Snapshot, "accounts" | "transactions" | "bills">, statements: Statement[]): void {
  for (const account of s.accounts) {
    const mine = statements.filter((x) => x.accountId === account.id);
    const list = [...new Map(mine.flatMap((x) => x.txs).map((o) => [[o.id, o.date, o.amount, o.memo].join("|"), o])).values()];
    if (!list.length) continue;
    const found = match(account, list, s.transactions);
    const credit = account.type === "CREDIT";
    for (const o of list) {
      const { name, n, total, inApp } = readMemo(o.memo);
      let t = found.get(o);
      if (!t) {
        const end = mine.find((x) => x.txs.includes(o))?.end ?? o.date;
        const bill = credit ? s.bills[account.id]?.find((b) => b.billClosingDate && days(String(b.billClosingDate).slice(0, 10), end) <= 3) : undefined;
        t = {
          id: `ofx:${o.id}:${n ?? 0}:${o.amount}`,
          accountId: account.id,
          description: n ? `${name} ${n}/${total}` : name,
          currencyCode: "BRL",
          amount: credit ? -o.amount : o.amount,
          date: `${o.date}T12:00:00.000Z`,
          type: o.amount < 0 ? "DEBIT" : "CREDIT",
          status: "POSTED",
          category: null,
          creditCardMetadata: credit ? { installmentNumber: n, totalInstallments: total, billId: bill?.id } : null,
          ofx: true,
        } as unknown as Transaction;
        s.transactions.push(t);
      }
      t.purchaseId = `${account.id}|${o.id}`;
      t.memo = o.memo;
      if (inApp) t.inApp = true;
    }
  }
}
