import { accountLabel, monthKey, parseMonth, txName } from "@/lib/analytics";
import { groupOf } from "@/lib/categories";
import { privacy } from "@/lib/privacy";
import { loadView } from "@/lib/view";

export const dynamic = "force-dynamic";

// Excel brasileiro: separador ";" e vírgula decimal; BOM para os acentos.
const cell = (v: string | number) => {
  const t = typeof v === "number" ? v.toFixed(2).replace(".", ",") : v;
  return /[;"\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};

/** Transações do mês (na visão atual: Só meus gastos ou Todos) em CSV, que o Excel e o Google Planilhas abrem. */
export async function GET(req: Request) {
  if ((await privacy()).hidden) return new Response("Desligado no modo demonstração.", { status: 403 });
  const loaded = await loadView();
  if (!loaded) return new Response("Sincronize os dados primeiro.", { status: 400 });
  const { s, view } = loaded;
  const month = parseMonth(new URL(req.url).searchParams.get("mes"));
  const acc = new Map(s.accounts.map((a) => [a.id, a]));
  const rows = view.transactions
    .filter((t) => monthKey(t.date) === month)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)))
    .map((t) => [String(t.date).slice(0, 10), txName(t), groupOf(s, t).name, accountLabel(acc.get(t.accountId)), t.type === "CREDIT" ? "Entrada" : "Saída", t.type === "CREDIT" ? t.amount : -Math.abs(t.amount), t.owner ?? ""]);
  const csv = "﻿" + [["Data", "Descrição", "Categoria", "Conta", "Tipo", "Valor (R$)", "Pessoa"], ...rows].map((r) => r.map(cell).join(";")).join("\r\n");
  return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="financas-${month}.csv"` } });
}
