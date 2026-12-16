import { allTenants } from "@/lib/accounts";
import { syncAll } from "@/lib/sync";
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
    out[t] = await withTenant(t, syncAll).then(
      (s) => ({ accounts: s.accounts.length, transactions: s.transactions.length, errors: s.errors.length }),
      (e) => ({ error: (e as Error).message }),
    );
  }
  return Response.json(out);
}
