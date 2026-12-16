import "server-only";
import { cookies } from "next/headers";
import { alerts } from "./alerts";
import { onlyMine } from "./analytics";
import { privacy } from "./privacy";
import { isSplit, label } from "./people";
import { readBudgets, readCards, readDismissed, readPeople, readSnapshot } from "./store";

/**
 * s: tudo (faturas e saldos). view: o que conta como gasto, conforme o botão
 * "Só meus gastos / Todos" (padrão: só meus). Sem divisão entre pessoas, tudo é do usuário.
 * people: nomes para escolher o dono; vazio sem divisão e no modo demonstração.
 */
export async function loadView() {
  const s = await readSnapshot();
  if (!s) return null;
  const cards = await readCards();
  const registry = await readPeople();
  const split = isSplit(registry);
  const { hidden } = await privacy();
  // Nome criado pelo usuário pode ser pessoal.
  if (hidden) s.groups = s.groups?.map((g) => (g.custom ? { ...g, name: "Categoria sua" } : g));
  const mine = !split || (await cookies()).get("scope")?.value !== "all";
  const people = split && !hidden ? registry.people.map(label) : [];
  // Chave do resumo guardado: cada visão tem o seu.
  const scope = !split ? "one" : mine ? "mine" : "all";
  return { s, cards, split, people, mine, scope, view: mine ? onlyMine(s, cards) : s };
}

export type Loaded = NonNullable<Awaited<ReturnType<typeof loadView>>>;

export async function loadAlerts(loaded: Loaded, month: string) {
  const all = alerts(loaded, await readBudgets(), month, await privacy());
  const dismissed = new Set(await readDismissed());
  const open = all.filter((a) => !dismissed.has(a.id));
  return { open, dismissed: all.length - open.length };
}
