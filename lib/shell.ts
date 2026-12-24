import "server-only";
import { cookies } from "next/headers";
import { addMonths, bankDates, monthKey, today } from "./analytics";
import { billMonth } from "./bills";
import { derived } from "./derived";
import { privacy } from "./privacy";
import { readSyncState } from "./store";
import { loadAlerts, loadView, PAGE_KEYS } from "./view";

/** O que a moldura das telas (menu e barra do mês) mostra: contador de avisos, meses com dados e até quando vão os dados. */
export type Shell = { alerts: number; months: string[]; syncedAt: string; bankDates: string; split: boolean; mine: boolean; transactions: number };

export const SHELL_KEY = "shell-cache.json";
export const SYNC_KEY = "sync.json";

async function compute(): Promise<Shell | null> {
  const loaded = await loadView();
  if (!loaded) return null;
  const { s, split, mine } = loaded;
  const current = monthKey(today());
  const keys = [
    current,
    ...s.transactions.flatMap((t) => [monthKey(t.date), billMonth(s, t) ?? current]),
    ...Object.values(s.bills).flat().map((b) => monthKey(b.dueDate)),
  ].sort();
  const months: string[] = [];
  for (let m = keys[0]; m <= keys[keys.length - 1]; m = addMonths(m, 1)) months.push(m);
  return { alerts: (await loadAlerts(loaded, current)).open.length, months, syncedAt: s.syncedAt, bankDates: bankDates(s), split, mine, transactions: s.transactions.length };
}

/** Sem dados devolve null. A conta fica guardada (lib/derived.ts): a moldura não baixa o snapshot em telas que não precisam dele. */
export async function loadShell(): Promise<Shell | null> {
  const all = (await cookies()).get("scope")?.value === "all";
  // Modo demonstração mascara o conteúdo na leitura: não se mistura com o que fica guardado.
  const shell = (await privacy()).hidden ? await compute() : await derived(SHELL_KEY, PAGE_KEYS, `${today()}|${all}`, compute);
  if (!shell) return null;
  // Uma conferência que não achou novidade não regrava o snapshot, mas conta como dado em dia.
  const checked = (await readSyncState().catch(() => null))?.checkedAt;
  return checked && checked > shell.syncedAt ? { ...shell, syncedAt: checked } : shell;
}
