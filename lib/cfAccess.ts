import "server-only";

/**
 * Liberação automática no Cloudflare Access. Opcional: sem CF_API_TOKEN o app só avisa que falta fazer isso no painel.
 * A política do app (allow) lista os e-mails que chegam ao site; ao convidar ou remover alguém o app mantém essa lista em dia.
 * Variáveis: CF_API_TOKEN (permissão "Access: Apps and Policies, Edit"), CF_ACCOUNT_ID, CF_ACCESS_APP_ID, CF_ACCESS_POLICY_ID.
 */
const env = () => {
  const { CF_API_TOKEN: token, CF_ACCOUNT_ID: account, CF_ACCESS_APP_ID: app, CF_ACCESS_POLICY_ID: policy } = process.env;
  return token && account && app && policy ? { token, path: `https://api.cloudflare.com/client/v4/accounts/${account}/access/apps/${app}/policies/${policy}` } : null;
};

export const cfAccessEnabled = () => !!env();

type Rule = { email?: { email: string } } & Record<string, unknown>;
type Policy = { include: Rule[]; [k: string]: unknown };

async function call(method: "GET" | "PUT", body?: unknown): Promise<Policy> {
  const e = env()!;
  const r = await fetch(e.path, { method, headers: { Authorization: `Bearer ${e.token}`, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(15_000) });
  const j = (await r.json().catch(() => null)) as { success?: boolean; result?: Policy; errors?: { message: string }[] } | null;
  if (!r.ok || !j?.success || !j.result) throw new Error(`Cloudflare recusou (${r.status}): ${j?.errors?.[0]?.message ?? "sem detalhe"}`);
  return j.result;
}

/** Põe (add) ou tira o e-mail da política. Devolve false se o Cloudflare não está configurado. Só mexe nas regras de e-mail; as demais ficam como estão. */
export async function setAccessEmail(email: string, allowed: boolean): Promise<boolean> {
  if (!env()) return false;
  const e = email.trim().toLowerCase();
  const cur = await call("GET");
  const has = cur.include.some((r) => r.email?.email.toLowerCase() === e);
  if (has === allowed) return true;
  const include = allowed ? [...cur.include, { email: { email: e } }] : cur.include.filter((r) => r.email?.email.toLowerCase() !== e);
  // Sem nenhuma regra a política deixa de valer para todos; nunca grava lista vazia.
  if (include.length === 0) throw new Error("A política ficaria sem nenhum e-mail; não alterei o Cloudflare.");
  await call("PUT", { ...cur, include });
  return true;
}
