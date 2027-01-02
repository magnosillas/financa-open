import type { Snapshot, Transaction } from "./types";
import { isInternal } from "./categories";

/**
 * Extras do usuário (data/own.json).
 * match: nomes/trechos de contas dele que não estão conectadas, ex.: "Maria Silva" ou "chave pix 1234"; sempre internos.
 * external: trechos que sempre contam como entrada de fora, mesmo com saída correspondente.
 * pairDays: janela, em dias, para achar a saída correspondente (padrão 3).
 */
export type Own = { match: string[]; external?: string[]; pairDays?: number };

/** Cofrinho, reserva, resgate e aplicação só movem dinheiro dentro do banco: nunca viram entrada, com ou sem par. */
export const RESERVE = /cofrinho|dinheiro (reservado|retirado)|reserva|resgate|aplica[cç][aã]o|investment|fixed income|mutual funds/i;

/** Entrada que o banco chama de transferência/pagamento entre contas suas: só vale como interna se a saída existir em outra conta conectada. */
const TRANSFER_IN = /same person transfer|transfer - internal|transfer[eê]ncia interna|pagamento recebido/i;

const SAME_DOC = "mesmo CPF nos dois lados";
const abs = (t: Transaction) => Math.abs(t.amount);
const day = (t: Transaction) => Date.parse(String(t.date).slice(0, 10));
const doc = (p?: { documentNumber?: { value?: string } }) => p?.documentNumber?.value?.replace(/\D/g, "");
const plain = (v: string) => v.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/**
 * Marca como internas (fora de gastos e entradas) as transferências entre contas do próprio usuário:
 * 1) pagador e recebedor com o mesmo CPF/CNPJ; 2) texto da lista do usuário; 3) o mesmo valor saindo de uma
 * conta e entrando em outra em até 2 dias (inclui pagar a fatura de um cartão por Pix), salvo se o CPF/CNPJ mostrar que
 * uma das pontas é de outra pessoa.
 * Não mexe no que o usuário categorizou.
 */
export function markTransfers(s: Snapshot, own: Own = { match: [] }): void {
  const free = (t: Transaction) => t.bankCategory === undefined && !isInternal(t);
  const mark = (t: Transaction, why: string) => { t.internalWhy = why; };
  const needles = own.match.map(plain).filter(Boolean);

  // Quem paga nas saídas é o próprio usuário: o nome que mais aparece como pagador é o dele.
  const payers = new Map<string, number>();
  for (const t of s.transactions) {
    const n = t.type === "DEBIT" && t.paymentData?.payer?.name ? plain(t.paymentData.payer.name).trim() : "";
    if (n) payers.set(n, (payers.get(n) ?? 0) + 1);
  }
  const me = [...payers].sort((x, y) => y[1] - x[1])[0]?.[0];

  for (const t of s.transactions) {
    if (!free(t)) continue;
    const p = t.paymentData;
    const a = doc(p?.payer), b = doc(p?.receiver);
    if ((a && a === b) || (me && t.type === "DEBIT" && p?.receiver?.name && plain(p.receiver.name).trim() === me)) { mark(t, SAME_DOC); continue; }
    const text = plain(`${t.description ?? ""} ${p?.receiver?.name ?? ""} ${p?.payer?.name ?? ""}`);
    if (needles.some((n) => text.includes(n))) mark(t, "conta sua (lista em Regras)");
  }

  // CPF/CNPJ do usuário: de quem as contas conectadas pagam e em nome de quem recebem (pode ser mais de um, ex.: MEI).
  const mine = new Set(s.transactions.flatMap((t) => doc(t.type === "DEBIT" ? t.paymentData?.payer : t.paymentData?.receiver) || []));
  // O documento pode vir mascarado ("***.456.789-**"): sobra só o miolo.
  const third = (p?: { documentNumber?: { value?: string } }) => { const n = doc(p); return !!n && mine.size > 0 && ![...mine].some((m) => m.includes(n) || n.includes(m)); };
  const cardAccounts = new Set(s.accounts.filter((a) => a.type === "CREDIT").map((a) => a.id));
  /** O banco disse que o dinheiro foi para outra pessoa, ou veio de outra: valor igual é coincidência. Na fatura quem recebe é o banco do cartão, então ali não vale. */
  const others = (d: Transaction, c: Transaction) => !cardAccounts.has(c.accountId) && (third(d.paymentData?.receiver) || third(c.paymentData?.payer));

  const used = new Set<Transaction>();
  const credits = s.transactions.filter((t) => t.type === "CREDIT");
  for (const d of s.transactions) {
    if (d.type !== "DEBIT" || !(free(d) || d.internalWhy === SAME_DOC)) continue;
    const cat = d.category ?? "";
    // Compra no cartão ou débito de loja não é transferência: só Pix/TED/boleto/sem categoria.
    if (d.creditCardMetadata || !/transfer|pix|ted|doc|slip|^$|^other$/i.test(cat)) continue;
    const c = credits.find((x) => !used.has(x) && x.accountId !== d.accountId && abs(x) === abs(d) && Math.abs(day(x) - day(d)) <= 2 * 864e5 && !others(d, x));
    if (!c) continue;
    used.add(c);
    if (free(d)) mark(d, "o mesmo valor entrou em outra conta sua");
    if (!isInternal(c) && c.bankCategory === undefined) mark(c, "o mesmo valor saiu de outra conta sua");
  }

  // Só conta corrente: crédito na conta de cartão é pagamento de fatura (a despesa já está nas compras), mesmo pago por outra pessoa.
  // Entrada "entre contas" sem a saída em nenhuma conta conectada: veio de uma conta que o app não vê, então é entrada de fora.
  // Quando essa outra conta for conectada, a saída passa a existir e a entrada volta a ser interna, sem contar duas vezes.
  const bank = new Set(s.accounts.filter((a) => a.type !== "CREDIT").map((a) => a.id));
  const ext = (own.external ?? []).map(plain).filter(Boolean);
  const span = (own.pairDays ?? 3) * 864e5;
  const debits = s.transactions.filter((t) => t.type === "DEBIT" && !t.creditCardMetadata);
  for (const c of credits) {
    if (!bank.has(c.accountId) || c.bankCategory !== undefined || c.internalWhy || c.operationType === "PAGAMENTO_FATURA") continue;
    const label = `${c.category ?? ""} ${c.description ?? ""}`;
    if (!TRANSFER_IN.test(label) || RESERVE.test(label) || !isInternal(c)) continue;
    const text = plain(`${c.description ?? ""} ${c.paymentData?.payer?.name ?? ""}`);
    const forced = ext.some((n) => text.includes(n));
    if (needles.some((n) => text.includes(n)) || (used.has(c) && !forced)) continue;
    const pair = forced ? undefined : debits
      .filter((d) => !used.has(d) && abs(d) === abs(c) && Math.abs(day(d) - day(c)) <= span && !others(d, c))
      .sort((x, y) => Math.abs(day(x) - day(c)) - Math.abs(day(y) - day(c)))[0];
    if (pair) {
      used.add(pair);
      if (free(pair)) mark(pair, "o mesmo valor entrou em outra conta sua");
      mark(c, "o mesmo valor saiu de outra conta sua");
    } else {
      c.unpairedWhy = forced ? "entrada de fora (lista em Regras)" : "contada como entrada: não há saída igual em outra conta conectada";
    }
  }
}
