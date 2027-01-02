import "server-only";
import { accountLabel, addMonths, brl, byCategory, cardIds, cardNumber, isFuture, isInternal, isRefund, monthly, today } from "./analytics";
import { billStatus, cardBill } from "./bills";
import { groupOf } from "./categories";
import { savingsReport } from "./savings";
import type { Snapshot } from "./types";

/** Ferramentas que a IA da nuvem chama para buscar só o que a pergunta precisa (formato de funções da API compatível com a OpenAI). */
export const TOOLS = [
  {
    type: "function",
    function: {
      name: "buscar_transacoes",
      description: "Busca transações e devolve as mais recentes que casam, mais o total de gastos e de entradas de TODAS as que casam. Todos os filtros são opcionais.",
      parameters: {
        type: "object",
        properties: {
          texto: { type: "string", description: "Parte do nome do estabelecimento ou descrição, ex.: uber" },
          inicio: { type: "string", description: "Data inicial AAAA-MM-DD" },
          fim: { type: "string", description: "Data final AAAA-MM-DD. Sem ela, só até hoje; use para ver parcelas futuras" },
          categoria: { type: "string", description: "Nome da categoria, ex.: Mercado" },
          cartao: { type: "string", description: "Final do cartão (4 dígitos)" },
          tipo: { type: "string", enum: ["gasto", "entrada"] },
          limite: { type: "integer", description: "Quantas transações listar (máx. 40)" },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "resumo_do_mes",
      description: "Entradas, saídas e gastos por categoria de um mês.",
      parameters: { type: "object", properties: { mes: { type: "string", description: "AAAA-MM" } }, required: ["mes"] },
    },
  },
  {
    type: "function",
    function: {
      name: "faturas",
      description: "Faturas de cada cartão que vencem em um mês: valor a pagar, vencimento e situação.",
      parameters: { type: "object", properties: { mes: { type: "string", description: "AAAA-MM" } }, required: ["mes"] },
    },
  },
  {
    type: "function",
    function: {
      name: "guardado_por_mes",
      description: "Quanto o usuário guardou e retirou de caixinhas, cofrinhos, reservas e aplicações: por mês, média, por nome e saldo atual; com meses=1, também cada movimento. Use para toda pergunta sobre guardar, juntar, poupar ou investir.",
      parameters: {
        type: "object",
        properties: {
          meses: { type: "integer", description: "Quantos meses (padrão 6, máx. 24). Use 1 só se pedirem um mês específico ou a lista de movimentos; \"quanto guardo por mês\" é o padrão" },
          ate: { type: "string", description: "Último mês AAAA-MM; sem ele, o atual" },
          nome: { type: "string", description: "Só se pedirem uma caixinha específica: parte do nome dela" },
        },
      },
    },
  },
] as const;

type Loaded = { s: Snapshot; view: Snapshot };
const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");

export function runTool(name: string, args: Record<string, unknown>, { s, view }: Loaded): string {
  if (name === "buscar_transacoes") {
    const q = text(args.texto).toLowerCase(), from = text(args.inicio), to = text(args.fim) || today(), cat = text(args.categoria).toLowerCase();
    const card = text(args.cartao).slice(-4), kind = text(args.tipo);
    const limit = Math.min(Math.max(Number(args.limite) || 15, 1), 40);
    const cards = cardIds(s);
    const acc = new Map(s.accounts.map((a) => [a.id, a]));
    const hits = view.transactions
      .filter((t) => {
        const day = String(t.date).slice(0, 10);
        if (from && day < from) return false;
        if (to && day > to) return false;
        if (q && !`${t.merchant?.name ?? ""} ${t.description}`.toLowerCase().includes(q)) return false;
        if (cat && !groupOf(s, t).name.toLowerCase().includes(cat)) return false;
        if (card && cardNumber(t) !== card && !acc.get(t.accountId)?.number?.endsWith(card)) return false;
        if (kind === "gasto" && t.type !== "DEBIT") return false;
        if (kind === "entrada" && t.type !== "CREDIT") return false;
        return true;
      })
      .sort((a, b) => String(b.date).localeCompare(String(a.date)));
    const real = hits.filter((t) => !isInternal(t) && !isFuture(t));
    const out = real.filter((t) => t.type === "DEBIT").reduce((x, t) => x + Math.abs(t.amount), 0);
    const inn = real.filter((t) => t.type === "CREDIT" && !isRefund(t, cards)).reduce((x, t) => x + t.amount, 0);
    const rows = hits.slice(0, limit).map((t) => `${String(t.date).slice(0, 10)} | ${t.merchant?.name || t.description} | ${groupOf(s, t).name} | ${accountLabel(acc.get(t.accountId))} | ${t.type === "CREDIT" ? "+" : "-"}${Math.abs(t.amount).toFixed(2)}${isInternal(t) ? " | interna" : ""}`);
    return `${hits.length} transações encontradas (gastos ${brl(out)}, entradas ${brl(inn)}, sem as internas). ${hits.length > limit ? `Mostrando as ${limit} mais recentes.\n` : "\n"}${rows.join("\n")}`;
  }
  if (name === "guardado_por_mes") {
    const until = text(args.ate);
    return savingsReport(view, {
      months: Math.min(Math.max(Math.trunc(Number(args.meses)) || 6, 1), 24),
      until: /^\d{4}-\d{2}$/.test(until) ? until : undefined,
      filter: text(args.nome),
    });
  }
  const month = /^\d{4}-\d{2}$/.test(text(args.mes)) ? text(args.mes) : today().slice(0, 7);
  if (name === "resumo_do_mes") {
    const m = monthly(view, 1000, month).find((x) => x.month === month);
    const cats = byCategory(view, month).map((c) => `${c.name} ${brl(c.total)}`).join("; ");
    return `${month}: entradas ${brl(m?.income ?? 0)}, saídas ${brl(m?.expense ?? 0)}. Por categoria: ${cats || "sem gastos"}.`;
  }
  if (name === "faturas") {
    const lines = s.accounts.filter((a) => a.type === "CREDIT").map((a) => {
      const b = cardBill(s, a, month);
      return b.official || b.txs.length ? `${accountLabel(a)}: vence ${b.due ?? "?"}, a pagar ${brl(b.total)}, ${billStatus(b.status)}` : null;
    }).filter(Boolean);
    return lines.length ? lines.join("\n") : `Nenhuma fatura com vencimento em ${month} (vizinhos: ${addMonths(month, -1)}, ${addMonths(month, 1)}).`;
  }
  return `Ferramenta desconhecida: ${name}`;
}
