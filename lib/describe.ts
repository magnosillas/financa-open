/**
 * Texto alternativo de um gráfico, com os valores: "Título. rótulo: valor; rótulo: valor."
 * No modo demonstração os textos já chegam mascarados do servidor, então nada real vai para o leitor de tela.
 */
export function describe(label: string, data: { label: string; tip: { text: string }[] }[]): string {
  const rows = data.map((d) => `${d.label}: ${d.tip.map((r) => r.text).join(", ")}`);
  return rows.length ? `${label}. ${rows.join("; ")}.` : `${label}. Sem dados.`;
}
