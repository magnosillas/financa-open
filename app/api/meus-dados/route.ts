import { revalidatePath } from "next/cache";
import { me } from "@/lib/accounts";
import { Locked } from "@/lib/dk";
import { kvExport, kvRequest } from "@/lib/kv";
import { openLocked, unzipBackup } from "@/lib/backup";
import { restore } from "@/lib/restore";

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

/** Restaura uma cópia feita pelo GET acima. O corpo é o arquivo compactado (gzip); o tipo próprio impede envio por formulário de outro site. */
export async function POST(req: Request) {
  const who = await me();
  if (!who.allowed) return new Response("Sem acesso.", { status: 403 });
  if (req.headers.get("content-type") !== "application/gzip" || !["same-origin", null].includes(req.headers.get("sec-fetch-site"))) return new Response("Pedido inválido.", { status: 400 });
  try {
    let raw = unzipBackup(Buffer.from(await req.arrayBuffer()));
    // Cópia trancada: a senha vem junto, no corpo.
    const sent = raw.startsWith('{"locked":') ? JSON.parse(raw) : null;
    if (sent) raw = await openLocked(sent.locked, String(sent.secret ?? ""));
    await kvRequest(() => restore(raw));
    revalidatePath("/", "layout");
    return new Response(null, { status: 204 });
  } catch (e) {
    return new Response((e as Error).message, { status: e instanceof Locked ? 423 : 400 });
  }
}
