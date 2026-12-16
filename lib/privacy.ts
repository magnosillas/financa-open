import "server-only";
import { cookies } from "next/headers";
import { accountLabel, brl, institution } from "./analytics";
import { NO_CARD, txHref, type TxFilter } from "./links";
import type { Account, Cards, Snapshot } from "./types";

/**
 * Modo demonstração. Mascara no servidor: o valor real nem chega ao navegador,
 * então não aparece ao copiar, inspecionar ou carregar a página.
 */
export async function privacy() {
  const hidden = (await cookies()).get("privacy")?.value === "on";
  return {
    hidden,
    brl: (n: number) => (hidden ? "R$ •••••" : brl(n)),
    /** Valor para desenhar gráfico: no modo demonstração vai só a proporção (0 a 100), nunca o número. */
    plot: (max: number) => (v: number) => (hidden ? Math.round((v / (max || 1)) * 100) : Math.round(v * 100) / 100),
    text: (v: string | null | undefined) => (hidden ? "•••••" : (v ?? "")),
    /** i: posição na lista, para distinguir os cartões sem mostrar o final nem o apelido. */
    card: (last4: string | null, cards: Cards, i: number) =>
      !last4 ? "Sem cartão informado" : hidden ? `Cartão ${i + 1}` : cards[last4]?.name ? `${cards[last4].name} •${last4}` : `Cartão •${last4}`,
    /** Link para as transações; final de cartão e nome de loja não vão para o navegador no modo demonstração. */
    link: (f: TxFilter) => (hidden && ((f.cartao && f.cartao !== NO_CARD) || f.q) ? undefined : txHref(f)),
    account: (s: Snapshot, a: Account | undefined) =>
      hidden && a ? `${a.type === "CREDIT" ? "Cartão" : "Conta"} ${institution(s, a)}` : accountLabel(a),
  };
}
