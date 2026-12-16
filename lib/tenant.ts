import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { headers } from "next/headers";

/** Quem está logado: o proxy confere o JWT do Cloudflare Access e repassa o e-mail neste header. Sem Access (PC), todo mundo é "default". */
export const EMAIL_HEADER = "x-tenant-email";
const authOn = () => !!process.env.CF_ACCESS_AUD;

const als = new AsyncLocalStorage<string>();
/** Roda `fn` como outro tenant (cron, administração). */
export const withTenant = <T>(t: string, fn: () => Promise<T>) => als.run(t, fn);

export async function tenant(): Promise<string> {
  const t = als.getStore();
  if (t) return t;
  let email: string | null = null;
  try {
    email = (await headers()).get(EMAIL_HEADER);
  } catch {} // fora de uma requisição (timer local)
  if (email) return email.toLowerCase();
  if (authOn()) throw new Error("Sem identidade: o acesso exige login.");
  return "default";
}
