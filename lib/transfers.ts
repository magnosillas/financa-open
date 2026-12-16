import type { Snapshot, Transaction } from "./types";
import { isInternal } from "./categories";

/** Extras do usuário (data/own.json): nomes/trechos de contas dele que não estão conectadas, ex.: "Maria Silva" ou "chave pix 1234". */
export type Own = { match: string[] };

const abs = (t: Transaction) => Math.abs(t.amount);
const day = (t: Transaction) => Date.parse(String(t.date).slice(0, 10));
const doc = (p?: { documentNumber?: { value?: string } }) => p?.documentNumber?.value?.replace(/\D/g, "");
const plain = (v: string) => v.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/**
 * Marca como internas (fora de gastos e entradas) as transferências entre contas do próprio usuário:
 * 1) pagador e recebedor com o mesmo CPF/CNPJ; 2) texto da lista do usuário; 3) o mesmo valor saindo de uma
 * conta e entrando em outra em até 2 dias (inclui pagar a fatura de um cartão por Pix).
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
    if ((a && a === b) || (me && t.type === "DEBIT" && p?.receiver?.name && plain(p.receiver.name).trim() === me)) { mark(t, "mesmo CPF nos dois lados"); continue; }
    const text = plain(`${t.description ?? ""} ${p?.receiver?.name ?? ""} ${p?.payer?.name ?? ""}`);
    if (needles.some((n) => text.includes(n))) mark(t, "conta sua (lista em Regras)");
  }

  const used = new Set<Transaction>();
  const credits = s.transactions.filter((t) => t.type === "CREDIT");
  for (const d of s.transactions) {
    if (d.type !== "DEBIT" || !free(d)) continue;
    const cat = d.category ?? "";
    // Compra no cartão ou débito de loja não é transferência: só Pix/TED/boleto/sem categoria.
    if (d.creditCardMetadata || !/transfer|pix|ted|doc|slip|^$|^other$/i.test(cat)) continue;
    const c = credits.find((x) => !used.has(x) && x.accountId !== d.accountId && abs(x) === abs(d) && Math.abs(day(x) - day(d)) <= 2 * 864e5);
    if (!c) continue;
    used.add(c);
    mark(d, "o mesmo valor entrou em outra conta sua");
    if (!isInternal(c) && c.bankCategory === undefined) mark(c, "o mesmo valor saiu de outra conta sua");
  }
}
