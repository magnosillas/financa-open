import { resumoDoDia, widgetBlocks } from "@/lib/hoje";
import { withTenant } from "@/lib/tenant";
import { loadView } from "@/lib/view";
import { ownerOfWidgetToken } from "@/lib/widget";
import { vaultStatus } from "@/lib/vault";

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
    // Com senha própria, o app manda a chave no header x-data-key; sem ela não há como abrir os dados.
    if (["locked", "setup"].includes(await vaultStatus())) return "locked" as const;
    const loaded = await loadView();
    return loaded ? resumoDoDia(loaded) : null;
  }).catch(() => null);
  if (out === "locked") return Response.json({ error: "Dados protegidos por senha: abra o link de configuração de novo em Minha conta." }, { status: 423, headers });
  if (!out) return Response.json({ error: "Sem dados ainda. Sincronize no app." }, { status: 404, headers });
  return Response.json({ date: out.date, dataAt: out.dataAt, blocks: widgetBlocks(out) }, { headers });
}
