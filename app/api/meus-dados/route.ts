import { me } from "@/lib/accounts";
import { Locked } from "@/lib/dk";
import { kvExport } from "@/lib/kv";

export const dynamic = "force-dynamic";

/** "Exportar meus dados": tudo o que o app guarda da pessoa logada, em JSON. Sem as credenciais da Pluggy nem o token do widget. */
export async function GET() {
  const who = await me();
  try {
    const data = await kvExport();
    const body = JSON.stringify({ exportedAt: new Date().toISOString(), account: who.email, data }, null, 2);
    return new Response(body, { headers: { "Content-Type": "application/json; charset=utf-8", "Content-Disposition": `attachment; filename="minhas-financas-${new Date().toISOString().slice(0, 10)}.json"`, "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof Locked) return new Response(e.message, { status: 423 });
    throw e;
  }
}
