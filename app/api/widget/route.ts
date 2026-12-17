import { resumoDoDia } from "@/lib/hoje";
import { withTenant } from "@/lib/tenant";
import { loadView } from "@/lib/view";
import { ownerOfWidgetToken } from "@/lib/widget";

export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "no-store" };

/**
 * Só leitura, para o widget do Android. Não passa pelo Access (o proxy deixa passar este caminho): a porta é o token
 * no header Authorization. Devolve o mínimo: saldo total, gastos de hoje e ontem, as 5 últimas compras do dia (com de onde saíram) e o saldo por banco e de quando são os dados.
 */
export async function GET(req: Request) {
  const token = /^Bearer (\S+)$/.exec(req.headers.get("authorization") ?? "")?.[1] ?? "";
  const email = await ownerOfWidgetToken(token).catch(() => null);
  if (!email) return new Response("Não autorizado.", { status: 401, headers });
  const out = await withTenant(email, async () => {
    const loaded = await loadView();
    return loaded ? resumoDoDia(loaded) : null;
  }).catch(() => null);
  if (!out) return Response.json({ error: "Sem dados ainda. Sincronize no app." }, { status: 404, headers });
  return Response.json(
    {
      date: out.date, balance: out.balance, spentToday: out.spentToday, spentYesterday: out.spentYesterday, dataAt: out.dataAt,
      banks: out.banks.map((b) => ({ bank: b.bank, balance: b.balance, at: b.at })),
      last: out.recent.slice(0, 10).map((t) => ({ day: t.day, name: t.name, where: t.where, amount: t.amount })),
    },
    { headers },
  );
}
