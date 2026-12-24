import type { Snapshot } from "./types";

// Vindo direto da Pluggy é Date; lido do arquivo é texto.
const day = (d: unknown) => String(d instanceof Date ? d.toISOString() : d).slice(0, 10);

/**
 * Traz do snapshot anterior o que já saiu do período que a Pluggy devolve (12 meses).
 * Dentro do período vale só o que veio agora: o que sumiu foi apagado ou trocou de id no banco.
 * old precisa ser o arquivo cru, sem as regras de categoria aplicadas.
 * back: contas que acabaram de voltar (lib/reconnect.ts). Nelas o banco pode mandar menos que o período todo, então vale o
 * antigo até o primeiro lançamento novo, também nas próximas sincronizações (since).
 */
export function keepHistory(old: Snapshot, fresh: Snapshot, dateFrom: string, back: Set<string> = new Set()): Snapshot {
  const accounts = new Set(fresh.accounts.map((a) => a.id));
  const ids = new Set(fresh.transactions.map((t) => t.id));
  // Vale sempre o dia mais antigo já visto: se o banco completar o histórico depois, não duplica. "9999": ainda não mandou nada.
  const since: Record<string, string> = {};
  for (const id of accounts) {
    const known = old.since?.[id] ?? (back.has(id) ? "9999" : undefined);
    if (!known) continue;
    const first = fresh.transactions.reduce((min, t) => (t.accountId === id && day(t.date) < min ? day(t.date) : min), known);
    if (first > dateFrom) since[id] = first;
  }
  const kept = old.transactions.filter((t) => accounts.has(t.accountId) && day(t.date) < (since[t.accountId] ?? dateFrom) && !ids.has(t.id));

  const bills = { ...fresh.bills };
  for (const [id, list] of Object.entries(old.bills)) {
    if (!accounts.has(id)) continue;
    const now = fresh.bills[id] ?? [];
    // Faturas vêm sem filtro de data: o período é da mais antiga devolvida em diante.
    const first = now.map((b) => day(b.dueDate)).sort()[0] ?? "9999";
    bills[id] = [...now, ...list.filter((b) => day(b.dueDate) < first && !now.some((n) => n.id === b.id))];
  }
  return { ...fresh, transactions: [...fresh.transactions, ...kept], bills, ...(Object.keys(since).length && { since }) };
}
