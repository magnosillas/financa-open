/** Valor do filtro de cartão para o que o banco mandou sem dizer o cartão. */
export const NO_CARD = "sem";

export type TxFilter = { mes?: string; todos?: string; conta?: string; cat?: string; cartao?: string; tipo?: string; q?: string; volta?: string };

/** Endereço de Transações com esses filtros; volta é a tela de onde a pessoa veio. */
export const txHref = (f: TxFilter) =>
  `/transacoes?${new URLSearchParams(Object.entries(f).filter((x): x is [string, string] => !!x[1]))}`;

const BACK: Record<string, string> = { "/": "Visão geral", "/relatorios": "Relatórios", "/orcamento": "Orçamento" };

/** Vem da URL: só aceita as telas conhecidas do próprio app. */
export function parseBack(v: unknown): { href: string; label: string } | null {
  const m = typeof v === "string" && /^(\/[a-z]*)\?mes=\d{4}-\d{2}$/.exec(v);
  return m && BACK[m[1]] ? { href: m[0], label: BACK[m[1]] } : null;
}
