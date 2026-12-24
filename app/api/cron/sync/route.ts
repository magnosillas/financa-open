import { allTenants } from "@/lib/accounts";
import { mailBackup } from "@/lib/mailBackup";
import { mailAlerts } from "@/lib/notify";
import { kvRequest } from "@/lib/kv";
import { syncAll } from "@/lib/sync";
import { vaultStatus } from "@/lib/vault";
import { withTenant } from "@/lib/tenant";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Chamado pelo cron da Vercel (vercel.json). A Vercel manda "Authorization: Bearer $CRON_SECRET". */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return new Response("Não autorizado.", { status: 401 });
  // Um tenant com problema (credencial errada, sem itens) não pode parar os outros.
  const out: Record<string, unknown> = {};
  for (const t of await allTenants()) {
    out[t] = await withTenant(t, () => kvRequest(async () => {
      // Dados com senha própria: o servidor não tem a chave, então só atualizam quando a pessoa abre o app (ou o app do celular pede).
      const st = await vaultStatus().catch(() => "off");
      if (st === "locked" || st === "setup") return { skipped: "dados protegidos por senha", backup: await mailBackup().catch((e: Error) => e.message) }; // a cópia vai trancada, não precisa da chave
      let result: Record<string, unknown>;
      try {
        const s = await syncAll({ ifChanged: true });
        result = !s ? { unchanged: true } : { accounts: s.accounts.length, transactions: s.transactions.length, errors: s.errors.length };
      } catch (e) {
        result = { error: (e as Error).message };
      }
      // Aviso por e-mail com o que já existe, mesmo se a sincronização falhou; nunca derruba o loop.
      result.mailed = await mailAlerts().catch(() => 0);
      return result;
    }));
  }
  return Response.json(out);
}
