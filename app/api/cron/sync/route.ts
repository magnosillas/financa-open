import { syncAll } from "@/lib/sync";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Chamado pelo cron da Vercel (vercel.json). A Vercel manda "Authorization: Bearer $CRON_SECRET". */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return new Response("Não autorizado.", { status: 401 });
  try {
    const s = await syncAll();
    return Response.json({ accounts: s.accounts.length, transactions: s.transactions.length, errors: s.errors });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 500 });
  }
}
