import { syncAll } from "@/lib/sync";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** ?auto=1 (o app abriu com dados antigos) só baixa se algum banco renovou; o botão sempre busca tudo. */
export async function POST(req: Request) {
  try {
    const s = new URL(req.url).searchParams.get("auto") === "1" ? await syncAll({ ifChanged: true }) : await syncAll();
    if (!s) return Response.json({ unchanged: true });
    return Response.json({
      accounts: s.accounts.length,
      transactions: s.transactions.length,
      investments: s.investments.length,
      loans: s.loans.length,
      errors: s.errors,
    });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 500 });
  }
}
