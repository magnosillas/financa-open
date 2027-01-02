import { accountLabel, addMonths, brl, cardIds, countedTx, isInternal, monthKey, savingsBoxes, today, txName } from "./analytics";
import { RESERVE } from "./transfers";
import type { Snapshot, Transaction } from "./types";

/**
 * Quanto foi guardado e retirado de caixinhas, cofrinhos, reservas e aplicações.
 * É dinheiro que só muda de lugar: continua fora de gastos e entradas; aqui é só a conta de quanto foi guardado.
 */
const plain = (v: string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const OUT = /resgat|retirad/;
const IN = /reservad|guardad|aplicac/;

/** O texto do banco decide o sentido (há banco que manda "Dinheiro reservado" como crédito); sem ele, vale saída = guardou. */
function direction(t: Transaction): { into: boolean; said: boolean } {
  const d = plain(t.description ?? "");
  if (OUT.test(d)) return { into: false, said: true };
  if (IN.test(d)) return { into: true, said: true };
  return { into: t.type === "DEBIT", said: false };
}

export type Move = { day: string; month: string; accountId: string; name: string; into: boolean; amount: number };

export function savingsMoves(s: Snapshot): Move[] {
  const cards = cardIds(s);
  const legs = new Map<string, { debit: number; credit: number; moves: Move[] }>();
  const out: Move[] = [];
  for (const t of countedTx(s)) {
    if (cards.has(t.accountId) || !isInternal(t) || !RESERVE.test(`${t.category ?? ""} ${t.description ?? ""}`)) continue;
    const { into, said } = direction(t);
    // Boleto que o banco classificou como investimento, sem dizer que é aplicação nem reserva: é pagamento, não dinheiro guardado.
    if (!said && t.operationType === "BOLETO") continue;
    const amount = Math.abs(t.amount);
    const move: Move = { day: String(t.date).slice(0, 10), month: monthKey(t.date), accountId: t.accountId, name: txName(t), into, amount };
    if (said) {
      // O mesmo movimento pode vir com as duas pontas, uma com o nome da caixinha ("Dinheiro retirado Viagem") e outra sem
      // ("Dinheiro retirado"), em sinais opostos: conta uma vez só e fica com o nome mais completo.
      const key = [move.accountId, move.day, amount.toFixed(2), into].join("|");
      const n = legs.get(key) ?? { debit: 0, credit: 0, moves: [] };
      legs.set(key, n);
      const pair = n.moves[n[t.type === "DEBIT" ? "debit" : "credit"]++];
      if (pair) {
        if (move.name.length > pair.name.length) pair.name = move.name;
        continue;
      }
      n.moves.push(move);
    }
    out.push(move);
  }
  return out;
}

const sum = (list: Move[], into: boolean) => list.filter((m) => m.into === into).reduce((x, m) => x + m.amount, 0);

/** Texto pronto para o assistente, com as contas já feitas: por mês, média, por nome e saldo atual. names: false não cita nomes. */
export function savingsReport(s: Snapshot, { months = 6, until = today().slice(0, 7), filter = "", names = true } = {}): string {
  const now = today().slice(0, 7);
  const end = until > now ? now : until;
  const first = s.transactions.reduce((x, t) => (monthKey(t.date) < x ? monthKey(t.date) : x), end);
  const keys: string[] = [];
  for (let m = end; keys.length < months && m >= first; m = addMonths(m, -1)) keys.unshift(m);

  const all = savingsMoves(s).filter((m) => keys.includes(m.month));
  const q = plain(filter.trim());
  const hit = q ? all.filter((m) => plain(m.name).includes(q)) : all;
  const moves = hit.length ? hit : all;
  const lines: string[] = [];
  if (q && !hit.length && all.length) lines.push(`Nenhum movimento tem "${filter.trim()}" no nome; abaixo estão todos.`);

  const line = (label: string, list: Move[]) => `- ${label}: guardou ${brl(sum(list, true))}, retirou ${brl(sum(list, false))}, líquido ${brl(sum(list, true) - sum(list, false))}`;
  if (moves.length) {
    lines.push("Guardado em caixinhas, cofrinhos, reservas e aplicações (não é gasto nem entrada):");
    for (const k of keys) lines.push(line(k === now ? `${k} (mês em andamento)` : k, moves.filter((m) => m.month === k)));
    lines.push(line("Total do período", moves));
    const closed = keys.filter((k) => k !== now);
    // Quem guarda e retira no mesmo mês não juntou: a média que responde "quanto eu guardo" é a líquida.
    const past = moves.filter((m) => m.month !== now);
    if (closed.length) lines.push(`- Média por mês, sem o mês em andamento: líquido ${brl((sum(past, true) - sum(past, false)) / closed.length)} (o que ficou guardado de fato); só depósitos, sem descontar retiradas, ${brl(sum(past, true) / closed.length)}`);
    if (names) {
      const by = new Map<string, Move[]>();
      for (const m of moves) by.set(m.name, [...(by.get(m.name) ?? []), m]);
      const top = [...by].sort((a, b) => sum(b[1], true) + sum(b[1], false) - sum(a[1], true) - sum(a[1], false));
      lines.push("Por nome no extrato (o banco nem sempre diz qual caixinha; aplicação em RDB também pode ser caixinha):");
      for (const [name, list] of top.slice(0, 8)) lines.push(line(name, list));
      if (top.length > 8) lines.push(`- e mais ${top.length - 8} nomes, já dentro do total`);
    }
    // Um mês só: lista cada movimento, para conferir com o extrato do banco.
    if (names && keys.length === 1) {
      const acc = new Map(s.accounts.map((a) => [a.id, a]));
      const list = [...moves].sort((a, b) => a.day.localeCompare(b.day));
      lines.push("Movimentos do mês:");
      for (const m of list.slice(0, 30)) lines.push(`- ${m.day} | ${m.into ? "guardou" : "retirou"} ${brl(m.amount)} | ${m.name} | ${accountLabel(acc.get(m.accountId))}`);
      if (list.length > 30) lines.push(`- e mais ${list.length - 30}, já dentro do total`);
    }
  } else lines.push(`Nenhum movimento de caixinha, cofrinho, reserva ou aplicação no extrato${keys.length ? ` de ${keys[0]} a ${end}` : ""}.`);

  const boxes = savingsBoxes(s);
  if (names && boxes.length) lines.push(`Saldo atual: ${boxes.map((b) => `${b.name} ${brl(b.amount)}`).join("; ")}.`);
  return lines.join("\n");
}
