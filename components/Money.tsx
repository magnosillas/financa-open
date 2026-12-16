/** Recebe o texto já formatado (ou mascarado) e deixa R$ e centavos menores. tone "auto" pinta só o negativo. */
export default function Money({ children, tone }: { children: string; tone?: "auto" | "pos" | "neg" }) {
  const [, sign, symbol, whole, cents] = /^([-−+~]?)\s*(R\$)\s*([^,]+)(,\d+)?$/.exec(children) ?? [];
  const color = tone === "auto" ? (sign === "-" || sign === "−" ? "neg" : "") : (tone ?? "");
  if (!symbol) return <span className={`money ${color}`}>{children}</span>;
  return (
    <span className={`money ${color}`}>
      {sign}<i>{symbol}</i><b>{whole}</b>{cents && <s>{cents}</s>}
    </span>
  );
}
