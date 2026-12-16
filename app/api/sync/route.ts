import { syncAll } from "@/lib/sync";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST() {
  try {
    const s = await syncAll();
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
