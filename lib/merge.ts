import type { Snapshot } from "./types";

const day = (d: unknown) => String(d).slice(0, 10);

/**
 * Traz do snapshot anterior o que já saiu do período que a Pluggy devolve (12 meses).
 * Dentro do período vale só o que veio agora: o que sumiu foi apagado ou trocou de id no banco.
 * old precisa ser o arquivo cru, sem as regras de categoria aplicadas.
 */
export function keepHistory(old: Snapshot, fresh: Snapshot, dateFrom: string): Snapshot {
  // shortcut: conta que sai da Pluggy (ou é reconectada com outro id) perde o histórico; mapear contas se isso acontecer.
  const accounts = new Set(fresh.accounts.map((a) => a.id));
  const ids = new Set(fresh.transactions.map((t) => t.id));
  const kept = old.transactions.filter((t) => accounts.has(t.accountId) && day(t.date) < dateFrom && !ids.has(t.id));

  const bills = { ...fresh.bills };
  for (const [id, list] of Object.entries(old.bills)) {
    if (!accounts.has(id)) continue;
    const now = fresh.bills[id] ?? [];
    // Faturas vêm sem filtro de data: o período é da mais antiga devolvida em diante.
    const first = now.map((b) => day(b.dueDate)).sort()[0] ?? "9999";
    bills[id] = [...now, ...list.filter((b) => day(b.dueDate) < first && !now.some((n) => n.id === b.id))];
  }
  return { ...fresh, transactions: [...fresh.transactions, ...kept], bills };
}
